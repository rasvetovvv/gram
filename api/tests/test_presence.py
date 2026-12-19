from __future__ import annotations

import uuid
from datetime import UTC, datetime

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User, UserBlock, UserProfileDetails, UserSettings


async def test_batch_presence_respects_hidden_and_blocked_users(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    unauthenticated = await client.get("/api/users/presence", params={"ids": str(uuid.uuid4())})
    assert unauthenticated.status_code == 401
    logged = await client.post(
        "/api/auth/login", json={"identifier": "leon", "password": "GramDemo!2026"}
    )
    assert logged.status_code == 200
    me = await db_session.scalar(select(User).where(User.username == "leon"))
    assert me is not None
    shown = User(username="presence_shown", display_name="Visible", is_online=True)
    hidden = User(username="presence_hidden", display_name="Hidden", is_online=True)
    blocked = User(username="presence_blocked", display_name="Blocked", is_online=True)
    db_session.add_all([shown, hidden, blocked])
    await db_session.flush()
    for user in (shown, hidden, blocked):
        db_session.add(UserProfileDetails(user_id=user.id, last_seen_at=datetime.now(UTC)))
    db_session.add(UserSettings(user_id=hidden.id, show_online=False))
    db_session.add(UserBlock(blocker_id=blocked.id, blocked_id=me.id))
    await db_session.commit()
    params = {"ids": ",".join(str(user.id) for user in (shown, hidden, blocked, shown))}
    result = await client.get("/api/users/presence", params=params)
    assert result.status_code == 200, result.text
    readings = {row["user_id"]: row for row in result.json()}
    assert len(readings) == 2
    assert readings[str(shown.id)]["is_online"] is True
    assert readings[str(shown.id)]["last_seen_at"]
    assert readings[str(hidden.id)]["is_online"] is False
    assert readings[str(hidden.id)]["last_seen_at"] is None
    assert str(blocked.id) not in readings
    assert (await client.get("/api/users/presence", params={"ids": "invalid"})).status_code == 422
    too_many = ",".join(str(uuid.uuid4()) for _ in range(101))
    assert (await client.get("/api/users/presence", params={"ids": too_many})).status_code == 422
