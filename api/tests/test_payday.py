from datetime import UTC, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import main as main_module
from app import payday
from app import season_pass as winter
from app.config import DEMO_PASSWORD, DEMO_USERNAME
from app.models import PaydayWallet, PremiumEntitlement, User, utcnow


async def test_payday_claim_milestone_grace_and_premium_exchange(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = utcnow()
    monkeypatch.setattr(main_module, "utcnow", lambda: now)
    monkeypatch.setattr(winter, "SEASON_STARTS", now - timedelta(days=10))
    monkeypatch.setattr(winter, "SEASON_ENDS", now + timedelta(days=60))
    logged_in = await client.post(
        "/api/auth/login", json={"identifier": DEMO_USERNAME, "password": DEMO_PASSWORD}
    )
    assert logged_in.is_success
    assert (await client.post("/api/stars/top-up", json={"amount": 10000})).is_success
    purchase = await client.post("/api/pass/buy", json={"product": "full_plus"})
    assert purchase.is_success, purchase.text
    state = purchase.json()
    assert sum(reward["tickets"] for reward in state["full_track"]) == 264
    assert sum(reward["tickets"] for reward in state["lite_track"]) == 0
    assert state["payday"]["tickets"] == sum(
        reward["tickets"] for reward in state["full_track"] if reward["claimed"]
    )
    assert not state["payday"]["today_claimed"]
    user_id = await db_session.scalar(select(User.id).where(User.username == DEMO_USERNAME))
    entitlement = await db_session.scalar(
        select(PremiumEntitlement).where(
            PremiumEntitlement.user_id == user_id, PremiumEntitlement.plan == "monthly"
        )
    )
    assert entitlement is not None
    before = entitlement.expires_at = now + timedelta(days=10)
    await db_session.commit()

    first = (await client.post("/api/pass/payday/claim")).json()
    assert first["payday"]["today_claimed"]
    assert first["payday"]["tickets"] == state["payday"]["tickets"] + payday.DAILY_TICKETS
    assert first["payday"]["streak"] == 1
    assert first["xp"] == state["xp"] + 40 + 20  # Daily and the first season milestone.
    duplicate = (await client.post("/api/pass/payday/claim")).json()
    assert (duplicate["payday"], duplicate["xp"]) == (first["payday"], first["xp"])

    now += timedelta(days=1)
    second = (await client.post("/api/pass/payday/claim")).json()["payday"]
    assert second["streak"] == 2
    now += timedelta(days=2)
    third = (await client.post("/api/pass/payday/claim")).json()["payday"]
    assert third["streak"] == 3
    assert third["premium_grace_used"]
    assert third["tickets"] == second["tickets"] + 3
    now += timedelta(days=2)
    reset = (await client.post("/api/pass/payday/claim")).json()["payday"]
    assert reset["streak"] == 1
    assert not reset["premium_grace_used"]

    wallet = await db_session.get(PaydayWallet, user_id)
    assert wallet is not None
    wallet.tickets = payday.PREMIUM_COST
    await db_session.commit()
    exchanged = await client.post("/api/pass/payday/exchange")
    assert exchanged.is_success, exchanged.text
    assert exchanged.json()["payday"]["tickets"] == 0
    await db_session.refresh(entitlement)
    assert entitlement.expires_at is not None
    assert entitlement.expires_at.replace(tzinfo=UTC) == before + timedelta(days=7)
    assert (await client.post("/api/pass/payday/exchange")).status_code == 409
