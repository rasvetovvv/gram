from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from test_api import login_as, login_demo, register_partner

from app import season_pass as winter
from app.main import utcnow
from app.models import (
    Chat,
    ChatMember,
    Community,
    Message,
    Post,
    PostRepost,
    ProfileStory,
    SeasonClaim,
    SeasonPass,
    StarLedger,
    User,
    UserProfileDetails,
)


async def test_season_task_counts_actions_after_purchase_and_awards_once(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = utcnow()
    monkeypatch.setattr(winter, "SEASON_STARTS", now - timedelta(days=15))
    monkeypatch.setattr(winter, "SEASON_ENDS", now + timedelta(days=15))
    bought_at = now - timedelta(days=8)
    await login_demo(client)
    me = (await db_session.scalars(select(User).where(User.username == "leon"))).one()
    other = (await db_session.scalars(select(User).where(User.username == "maya"))).one()
    db_session.add(
        SeasonPass(user_id=me.id, season=winter.SEASON_KEY, track="lite", bought_at=bought_at)
    )

    monday = now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=now.weekday())
    # This fixture is about the season reward. Keep its actions out of the current week's goals.
    played_at = monday - timedelta(hours=1)
    for author_id, made_at in [
        *((other.id, played_at) for _ in range(4)),
        (other.id, bought_at - timedelta(days=1)),
        (me.id, played_at),
    ]:
        post = Post(author_id=author_id, content="A post for the season's repost goal.")
        db_session.add(post)
        await db_session.flush()
        db_session.add(PostRepost(post_id=post.id, user_id=me.id, created_at=made_at))

    saved = Chat(kind="saved", owner_id=me.id)
    direct = Chat(kind="direct")
    db_session.add_all([saved, direct])
    await db_session.flush()
    db_session.add_all(
        [
            ChatMember(chat_id=saved.id, user_id=me.id),
            ChatMember(chat_id=direct.id, user_id=me.id),
            ChatMember(chat_id=direct.id, user_id=other.id),
        ]
    )
    db_session.add_all(
        Message(chat_id=saved.id, sender_id=me.id, content="A private note.", created_at=played_at)
        for _ in range(40)
    )
    db_session.add_all(
        Message(
            chat_id=direct.id,
            sender_id=me.id,
            content="A system notification.",
            created_at=played_at,
            is_service=True,
        )
        for _ in range(40)
    )
    await db_session.commit()

    pending_rsp = await client.get("/api/pass")
    assert pending_rsp.status_code == 200, pending_rsp.text
    pending = pending_rsp.json()
    tasks = {task["key"]: task for task in pending["tasks"] if task["period"] == "season"}
    assert tasks["season-repost-5"]["progress"] == 4
    assert tasks["season-repost-5"]["done"] is False
    assert tasks["season-message-40"]["progress"] < 40

    post = Post(author_id=other.id, content="The fifth qualifying repost of the season.")
    db_session.add(post)
    await db_session.flush()
    db_session.add(PostRepost(post_id=post.id, user_id=me.id, created_at=played_at))
    await db_session.commit()
    completed = (await client.get("/api/pass")).json()
    repost_goal = next(task for task in completed["tasks"] if task["key"] == "season-repost-5")
    assert repost_goal["done"] is True
    assert completed["xp"] == pending["xp"] + repost_goal["xp"]
    assert (await client.get("/api/pass")).json()["xp"] == completed["xp"]


async def test_season_tasks_use_real_visits_personal_stories_and_addressed_gifts(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = utcnow()
    monkeypatch.setattr(winter, "SEASON_STARTS", now - timedelta(days=10))
    monkeypatch.setattr(winter, "SEASON_ENDS", now + timedelta(days=20))
    await register_partner(client, "task_sources")
    await login_as(client, "task_sources")
    me = (await db_session.scalars(select(User).where(User.username == "task_sources"))).one()
    other = (await db_session.scalars(select(User).where(User.username == "maya"))).one()
    details = await db_session.get(UserProfileDetails, me.id)
    assert details is not None
    details.streak_updated_at = None
    details.last_seen_at = now
    channel = Community(slug="task-source-channel", title="Task source", owner_id=me.id)
    bought_at = now - timedelta(days=5)
    db_session.add(channel)
    db_session.add(
        SeasonPass(user_id=me.id, season=winter.SEASON_KEY, track="lite", bought_at=bought_at)
    )
    await db_session.flush()

    for age in (2, 3, 7):
        moment = now - timedelta(days=age)
        db_session.add(
            SeasonClaim(
                user_id=me.id,
                season=winter.SEASON_KEY,
                key=f"task:visit:{moment.date().isoformat()}",
                created_at=moment,
            )
        )
    for author_id, channel_id, created_at in (
        (me.id, None, now),
        (me.id, None, now),
        (me.id, channel.id, now),
        (other.id, None, now),
        (me.id, None, bought_at - timedelta(days=1)),
    ):
        db_session.add(
            ProfileStory(
                author_id=author_id,
                community_id=channel_id,
                title="A story",
                media_url="/story.jpg",
                created_at=created_at,
            )
        )
    for recipient, item_type, created_at in (
        (other.id, "gift_model", now),
        (other.id, "gift_model", now),
        (None, "gift_model", now),
        (me.id, "gift_model", now),
        (other.id, "gift", now),
        (other.id, "gift_model", bought_at - timedelta(days=1)),
    ):
        db_session.add(
            StarLedger(
                user_id=me.id,
                counterparty_id=recipient,
                entity_type=item_type,
                kind="gift_purchase",
                description="Gift activity test",
                amount=-25,
                balance_after=0,
                created_at=created_at,
            )
        )
    await db_session.commit()

    me_response = await client.get("/api/users/me")
    assert me_response.status_code == 200, me_response.text
    profile = me_response.json()
    assert profile["streak_today"] is True
    state = (await client.get("/api/pass")).json()
    tasks = {task["key"]: task for task in state["tasks"]}
    assert tasks["visit"]["done"] is True
    assert tasks["season-visit-3"]["done"] is True
    assert tasks["season-visit-5"]["progress"] == 3
    assert tasks["stories-2"]["done"] is True
    assert tasks["stories-3"]["progress"] == 2
    assert tasks["season-story-3"]["progress"] == 2
    assert tasks["gifts-2"]["done"] is True
    assert tasks["season-gift-4"]["progress"] == 2
    repeated = (await client.get("/api/pass")).json()
    assert repeated["xp"] == state["xp"]
