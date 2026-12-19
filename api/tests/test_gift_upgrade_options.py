from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Gift, User


@pytest.mark.parametrize("keep", [None, True, False])
async def test_upgrade_details_option_preserves_default_and_charges_once(
    client: AsyncClient, db_session: AsyncSession, *, keep: bool | None
) -> None:
    login = await client.post(
        "/api/auth/login", json={"identifier": "leon", "password": "GramDemo!2026"}
    )
    assert login.status_code == 200
    owner = await db_session.scalar(select(User).where(User.username == "leon"))
    sender = await db_session.scalar(select(User).where(User.username != "leon").limit(1))
    assert owner is not None
    assert sender is not None
    gift = Gift(
        owner_id=owner.id,
        sender_id=sender.id,
        sender_hidden=True,
        slug="eternal-rose-900001",
        name="Eternal Rose",
        serial_number=900001,
        edition_size=1000000,
        message="Original note",
    )
    db_session.add(gift)
    await db_session.commit()
    assert (await client.post("/api/stars/top-up", json={"amount": 500})).status_code == 200
    before = (await client.get("/api/stars/wallet")).json()["balance"]
    cost = (await client.get("/api/gifts/catalog/eternal-rose")).json()["upgrade_price_stars"]
    path = f"/api/gifts/{gift.id}/upgrade"
    result = (
        await client.post(path)
        if keep is None
        else await client.post(path, json={"keep_original_details": keep})
    )
    assert result.status_code == 200, result.text
    assert result.json()["upgraded"] is True
    await db_session.refresh(gift)
    assert gift.message == (None if keep is False else "Original note")
    assert gift.sender_id == (None if keep is False else sender.id)
    assert gift.sender_hidden is (keep is not False)
    assert (await client.get("/api/stars/wallet")).json()["balance"] == before - cost
    assert (await client.post(path)).status_code == 409
    assert (await client.get("/api/stars/wallet")).json()["balance"] == before - cost
