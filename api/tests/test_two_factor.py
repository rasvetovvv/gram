from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import main, two_factor
from app.models import AuthIdentity, utcnow


async def test_setup_factor_uses_codes_once_and_revokes_other_sessions(  # noqa: PLR0915
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch,
) -> None:
    password = "Test-auth-factor!2026"  # noqa: S105
    user = {"username": "factor_demo", "email": "factor@example.net", "password": password}
    response = await client.post("/api/auth/register", json=user)
    assert response.status_code == 201, response.text
    first_session = (await client.get("/api/auth/sessions")).json()[0]["id"]
    client.cookies.clear()
    login = {"identifier": user["username"], "password": password}
    assert (await client.post("/api/auth/login", json=login)).status_code == 200
    started = await client.post("/api/auth/two-factor/start", json={"password": password})
    assert started.status_code == 200, started.text
    setup = started.json()
    fixed = utcnow()
    monkeypatch.setattr(main, "utcnow", lambda: fixed)
    secret = setup["secret"]
    counter = int(fixed.timestamp()) // two_factor.PERIOD
    current_code = two_factor.code_at(secret, counter)
    proof = {"enrollment": setup["enrollment"], "code": current_code}
    verified = await client.post("/api/auth/two-factor/confirm", json=proof)
    assert verified.status_code == 200, verified.text
    recovery = verified.json()["codes"]
    assert len(set(recovery)) == 8
    assert (await client.get("/api/auth/two-factor")).json() == {"enabled": True}
    sessions = (await client.get("/api/auth/sessions")).json()
    assert len(sessions) == 1
    assert sessions[0]["id"] != first_session
    identity = await db_session.scalar(
        select(AuthIdentity).where(AuthIdentity.email == user["email"])
    )
    assert identity is not None
    assert identity.totp_secret
    assert secret not in identity.totp_secret
    assert identity.totp_recovery_hashes
    assert recovery[0] not in identity.totp_recovery_hashes

    client.cookies.clear()
    assert (await client.post("/api/auth/login", json=login)).status_code == 428
    assert (await client.get("/api/auth/me")).status_code == 401
    replay = await client.post("/api/auth/login", json={**login, "two_factor_code": current_code})
    assert replay.status_code == 400
    monkeypatch.setattr(main, "utcnow", lambda: fixed + timedelta(seconds=30))
    next_code = two_factor.code_at(secret, counter + 1)
    valid = await client.post("/api/auth/login", json={**login, "two_factor_code": next_code})
    assert valid.status_code == 200, valid.text
    client.cookies.clear()
    payload = {**login, "two_factor_code": recovery[0]}
    assert (await client.post("/api/auth/login", json=payload)).status_code == 200
    client.cookies.clear()
    assert (await client.post("/api/auth/login", json=payload)).status_code == 400
    second_recovery = await client.post(
        "/api/auth/login", json={**login, "two_factor_code": recovery[1]}
    )
    assert second_recovery.status_code == 200
    disabled = await client.post(
        "/api/auth/two-factor/disable", json={"password": password, "code": recovery[2]}
    )
    assert disabled.json() == {"enabled": False}
    client.cookies.clear()
    assert (await client.post("/api/auth/login", json=login)).status_code == 200
