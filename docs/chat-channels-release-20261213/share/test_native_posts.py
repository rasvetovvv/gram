"""Thread cursors, parent resolution and moderation use the same rights as the website."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Chat, ChatMember, Community, Message, Post, UserBlock, UserSettings

PASSWORD = "post-fixture-password-42"  # noqa: S105


async def account(client: AsyncClient, username: str) -> dict:
    client.cookies.clear()
    response = await client.post(
        "/api/auth/register",
        json={
            "username": username,
            "email": f"{username}@example.net",
            "display_name": username,
            "password": PASSWORD,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["user"]


async def test_comment_threads_page_and_reuse_core_author_permissions(  # noqa: PLR0915
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner = await account(client, "postowner")
    owner_cookies = dict(client.cookies)
    response = await client.post("/api/feed", json={"content": "Thread fixture"})
    assert response.status_code == 201, response.text
    post_id = response.json()["id"]
    roots = []
    for i in range(5):
        r = await client.post(f"/api/feed/{post_id}/comments", json={"content": f"Root {i}"})
        assert r.status_code == 201, r.text
        roots.append(r.json()["id"])
    r = await client.post(
        f"/api/feed/{post_id}/comments", json={"content": "Reply", "parent_id": roots[0]}
    )
    assert r.status_code == 201, r.text
    reply_id = r.json()["id"]
    url = f"/api/feed/{post_id}/comments/page"
    for sort in ["new", "old", "top"]:
        seen, cursor = [], None
        for _ in range(4):
            r = await client.get(
                url, params={"sort": sort, "limit": 2, **({"cursor": cursor} if cursor else {})}
            )
            assert r.status_code == 200, r.text
            page = r.json()
            seen += [c["id"] for c in page["comments"]]
            if not page["has_more"]:
                assert page["next_cursor"] is None
                break
            assert page["next_cursor"] != cursor
            cursor = page["next_cursor"]
        assert len(seen) == 5
        assert set(seen) == set(roots)
    first = (await client.get(url, params={"limit": 2})).json()
    assert (
        await client.get(url, params={"cursor": first["next_cursor"], "sort": "old"})
    ).status_code == 400
    assert (await client.get(url, params={"cursor": "bad-cursor"})).status_code == 400
    replies = (await client.get(f"/api/comments/{roots[0]}/replies")).json()["comments"]
    assert [r["id"] for r in replies] == [reply_id]
    assert replies[0]["reply_to_display_name"] == owner["display_name"]
    assert replies[0]["post_author_id"] == owner["id"]
    assert (await client.post(f"/api/comments/{reply_id}/like")).status_code == 200
    await account(client, "postreader")
    foreign = (await client.get(f"/api/comments/{reply_id}")).json()
    assert foreign["can_edit"] is False
    assert foreign["can_delete"] is False
    assert (
        await client.patch(f"/api/comments/{reply_id}", json={"content": "Hijacked"})
    ).status_code == 403
    assert (await client.delete(f"/api/comments/{reply_id}")).status_code == 403
    own = await client.post(f"/api/feed/{post_id}/comments", json={"content": "Reader comment"})
    own_id = own.json()["id"]
    assert (
        await client.patch(f"/api/comments/{own_id}", json={"content": "Reader edited"})
    ).status_code == 200
    client.cookies.clear()
    client.cookies.update(owner_cookies)
    context = (await client.get(f"/api/comments/{own_id}")).json()
    assert context["can_delete"] is True
    assert context["can_edit"] is False
    assert (await client.delete(f"/api/comments/{own_id}")).status_code == 200
    settings = await db_session.scalar(
        select(UserSettings).where(UserSettings.user_id == UUID(owner["id"]))
    )
    if settings is None:
        settings = UserSettings(user_id=UUID(owner["id"]))
        db_session.add(settings)
    settings.private_account = True
    await db_session.commit()
    await account(client, "poststranger")
    assert (await client.get(f"/api/comments/{reply_id}")).status_code == 403
    assert (await client.get(url)).status_code == 403


async def test_poll_duration_drafts_publication_and_deadline(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await account(client, "pollwriter")
    payload = {"content": "Question?", "poll_options": ["First", "Second"]}
    for invalid in (0, -1, 2, 8, True, 1.5):
        bad = {**payload, "poll_duration_days": invalid}
        assert (await client.post("/api/feed", json=bad)).status_code == 422
        assert (await client.post("/api/feed/drafts", json=bad)).status_code == 422
    original = (await client.post("/api/feed", json=payload)).json()["poll"]
    assert original["expires_at"] is None
    assert not original["is_expired"]
    draft = (
        await client.post("/api/feed/drafts", json={**payload, "poll_duration_days": 1})
    ).json()
    assert draft["poll_duration_days"] == 1
    for days in (3, 7):
        edit = await client.patch(
            "/api/feed/drafts/" + draft["id"], json={**payload, "poll_duration_days": days}
        )
        assert edit.json()["poll_duration_days"] == days
        assert (await client.get("/api/feed/drafts")).json()[0]["poll_duration_days"] == days
    body = {**payload, "poll_duration_days": 3}
    data = (await client.post("/api/feed", json=body)).json()
    path = "/api/feed/" + data["id"]
    expires = datetime.fromisoformat(data["poll"]["expires_at"])
    assert expires == datetime.fromisoformat(data["created_at"]).replace(tzinfo=UTC) + timedelta(
        days=3
    )
    assert not data["poll"]["is_expired"]
    assert (await client.patch(path, json={"content": ""})).status_code == 422
    assert (await client.post(path + "/poll/0")).status_code == 200
    assert (await client.post(path + "/poll/1")).status_code == 409
    post = await db_session.get(Post, UUID(data["id"]))
    post.created_at = datetime.now(UTC) - timedelta(days=5)
    await db_session.commit()
    await account(client, "pollreader")
    assert (await client.post(path + "/poll/1")).status_code == 409
    poll = (await client.get(path)).json()["poll"]
    assert poll["is_expired"]
    assert poll["total_votes"] == 1
    assert poll["my_choice"] is None


async def test_rescheduling_preserves_poll_lifetime(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await account(client, "queuewriter")
    data = (
        await client.post(
            "/api/feed",
            json={"content": "Question", "poll_options": ["A", "B"], "poll_duration_days": 1},
        )
    ).json()
    path = "/api/feed/" + data["id"]
    post = await db_session.get(Post, UUID(data["id"]))
    post.created_at = datetime.now(UTC) - timedelta(days=10)
    publish = datetime.now(UTC) + timedelta(days=3)
    post.publish_at = publish
    await db_session.commit()
    deadline = (await client.get(path)).json()["poll"]["expires_at"]
    assert datetime.fromisoformat(deadline) == publish + timedelta(days=1)
    assert (await client.post(path + "/poll/1")).status_code == 409
    now = datetime.now(UTC)
    published = await client.patch(path + "/schedule", json={"publish_at": None})
    assert published.status_code == 200
    assert datetime.fromisoformat(published.json()["poll"]["expires_at"]) >= now + timedelta(days=1)
    assert (await client.post(path + "/poll/1")).status_code == 200
    assert (await client.patch(path + "/schedule", json={"publish_at": None})).status_code == 409


async def test_publication_retry_one_post_and_caption_edit(client: AsyncClient) -> None:
    await account(client, "retrywriter")
    body = {
        "client_post_id": "retry-a",
        "content": "Caption",
        "image_urls": ["/media/posts/one.png"],
        "link_url": "https://example.org",
        "link_title": "Reference",
    }
    first = await client.post("/api/feed", json=body)
    assert first.status_code == 201, first.text
    post_id = first.json()["id"]
    url = f"/api/feed/{post_id}"
    assert (await client.post("/api/feed", json=body)).json()["id"] == post_id
    assert len((await client.get("/api/feed?author=retrywriter")).json()) == 1
    changed = await client.post("/api/feed", json={**body, "content": "Changed"})
    assert changed.status_code == 409
    edited = await client.patch(url, json={"content": "", "preserve_link": True})
    assert edited.status_code == 200
    assert edited.json()["link_title"] == "Reference"
    assert edited.json()["image_urls"] == body["image_urls"]
    replay = (await client.post("/api/feed", json=body)).json()
    assert replay["id"] == post_id
    assert replay["content"] == ""
    assert (await client.delete(url)).status_code == 200
    assert (await client.post("/api/feed", json=body)).status_code == 410
    await account(client, "retrysecond")
    assert (await client.post("/api/feed", json=body)).json()["id"] != post_id


async def test_owner_viewers_hide_restore_and_reports(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner = await account(client, "viewowner")
    cookies = dict(client.cookies)
    post = (await client.post("/api/feed", json={"content": "Views"})).json()
    url = "/api/feed/" + post["id"]
    report = {"target_type": "post", "target_id": post["id"], "reason": "spam"}
    assert (await client.post("/api/reports", json=report)).status_code == 400
    assert (await client.put("/api/feed/suppressions/post/" + post["id"])).status_code == 422
    for scope in ("post", "author"):
        assert (await client.post(url + "/not-interested?scope=" + scope)).status_code == 422
    await client.post(url + "/view")
    reader = await account(client, "viewreader")
    assert (await client.get(url + "/viewers")).status_code == 403
    for scope, target in (("post", post["id"]), ("author", owner["id"])):
        assert (await client.post(url + "/not-interested?scope=" + scope)).status_code == 200
        assert not any(row["id"] == post["id"] for row in (await client.get("/api/feed")).json())
        assert (await client.delete(f"/api/feed/suppressions/{scope}/{target}")).status_code == 200
        assert any(row["id"] == post["id"] for row in (await client.get("/api/feed")).json())
    assert (await client.post("/api/reports", json=report)).status_code == 201
    assert (await client.post(url + "/view")).json()["recorded"]
    assert not (await client.post(url + "/view")).json()["recorded"]
    client.cookies.clear()
    client.cookies.update(cookies)
    viewers = (await client.get(url + "/viewers")).json()
    assert [row["id"] for row in viewers] == [reader["id"]]
    db_session.add(UserBlock(blocker_id=UUID(owner["id"]), blocked_id=UUID(reader["id"])))
    await db_session.commit()
    assert (await client.get(url + "/viewers")).json() == []


async def test_sharing_is_atomic_and_checks_destinations(  # noqa: PLR0915
    client: AsyncClient, db_session: AsyncSession
) -> None:
    peer = await account(client, "sharepeer")
    stranger = await account(client, "sharestranger")
    me = await account(client, "sharewriter")
    mine = UUID(me["id"])
    other = UUID(peer["id"])
    channel = Community(owner_id=mine, slug="sharechannel", title="Test room", is_private=True)
    denied = Community(owner_id=other, slug="otherchannel", title="Other", is_private=True)
    secret = Chat(kind="secret", is_secret=True)
    saved = Chat(kind="saved", owner_id=mine, title="Saved")
    db_session.add_all([channel, denied, secret, saved])
    await db_session.flush()
    db_session.add_all(
        [ChatMember(chat_id=secret.id, user_id=mine), ChatMember(chat_id=saved.id, user_id=mine)]
    )
    await db_session.commit()
    post = (await client.post("/api/feed", json={"content": "Private source text"})).json()
    url = "/api/feed/" + post["id"] + "/share"
    lookup = await client.get("/api/feed/share-targets?q=sharepeer")
    assert lookup.status_code == 200, lookup.text
    assert [r["id"] for r in lookup.json()["people"]] == [peer["id"]]
    all_targets = (await client.get("/api/feed/share-targets")).json()
    assert [r["id"] for r in all_targets["channels"]] == [str(channel.id)]
    ids = {r["id"] for r in all_targets["conversations"]}
    assert str(saved.id) in ids
    assert str(secret.id) not in ids
    direct = {"kind": "user", "id": peer["id"]}
    own_channel = {"kind": "channel", "id": str(channel.id)}
    hidden = {"kind": "conversation", "id": str(secret.id)}
    for bad in (
        hidden,
        {"kind": "channel", "id": str(denied.id)},
        {"kind": "conversation", "id": str(mine)},
    ):
        assert (
            await client.post(url, json={"targets": [direct, own_channel, bad]})
        ).status_code == 403
    assert not list(await db_session.scalars(select(Message).where(Message.sender_id == mine)))
    assert not list(await db_session.scalars(select(Post).where(Post.community_id == channel.id)))
    targets = [direct, own_channel, direct, {"kind": "conversation", "id": str(saved.id)}]
    for retry in (False, True):
        result = await client.post(url, json={"targets": targets, "comment": "Look"})
        assert result.status_code == 200, result.text
        assert result.json() == {"sent": 3, "replayed": retry}
        targets.reverse()
    listing = (await client.get("/api/feed/share-targets?q=sharepeer")).json()
    conversation = listing["conversations"][0]
    assert not listing["people"]
    assert conversation["kind"] == "conversation"
    assert conversation["username"] == "sharepeer"
    alias = {"kind": "conversation", "id": conversation["id"]}
    second = await client.post(url, json={"targets": [direct, alias], "comment": "Other"})
    assert second.json()["sent"] == 1
    messages = list(await db_session.scalars(select(Message).where(Message.sender_id == mine)))
    assert len(messages) == 3
    shares = list(await db_session.scalars(select(Post).where(Post.community_id == channel.id)))
    assert len(shares) == 1
    for row in [*messages, *shares]:
        assert row.content.endswith("/post/" + post["id"])
        assert "Private source text" not in row.content
    db_session.add(UserBlock(blocker_id=other, blocked_id=mine))
    settings = await db_session.get(UserSettings, UUID(stranger["id"]))
    if settings is None:
        settings = UserSettings(user_id=UUID(stranger["id"]))
        db_session.add(settings)
    settings.who_can_message = "nobody"
    await db_session.commit()
    for bad in (direct, alias, {"kind": "user", "id": stranger["id"]}):
        assert (await client.post(url, json={"targets": [bad]})).status_code == 403


async def test_chat_broadcast_and_community_are_distinct_share_destinations(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner = await account(client, "twostudios")
    community = Community(owner_id=UUID(owner["id"]), slug="studio", title="Studio")
    db_session.add(community)
    await db_session.commit()
    room = await client.post("/api/chats/channels", json={
        "title": "Studio", "is_public": True, "handle": "studio_chat"
    })
    assert room.status_code == 201, room.text
    chat_id = room.json()["id"]
    source = (await client.post("/api/feed", json={"content": "Announcement"})).json()
    path = "/api/feed/" + source["id"] + "/share"
    result = (await client.get("/api/feed/share-targets?q=Studio")).json()
    assert [t["id"] for t in result["channels"]] == [str(community.id)]
    assert [t["id"] for t in result["broadcasts"]] == [chat_id]
    assert chat_id not in {t["id"] for t in result["conversations"]}
    target = {"kind": "broadcast", "id": chat_id}
    wrong = {"kind": "channel", "id": chat_id}
    assert (await client.post(path, json={"targets": [wrong]})).status_code == 403
    assert (await client.post(path, json={"targets": [target]})).json()["sent"] == 1
    assert (await client.post(path, json={"targets": [target]})).json()["replayed"] is True
    assert not list(await db_session.scalars(select(Post).where(Post.community_id == community.id)))
    messages = (await client.get(f"/api/chats/{chat_id}/messages")).json()
    assert len([m for m in messages if m["content"].endswith("/post/" + source["id"])]) == 1
    await account(client, "studioreader")
    assert (await client.post("/api/chats/channels/public/studio_chat")).status_code == 200
    assert not (await client.get("/api/feed/share-targets")).json()["broadcasts"]
    assert (await client.post(path, json={"targets": [target]})).status_code == 403
