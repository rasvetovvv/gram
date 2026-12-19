"""Identity isolation, credential revocation, permissions and conservation of bot Stars."""

from uuid import UUID

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import StarWallet, User
from app.native_bots import ManagedBot

PASSWORD = "bot-fixture-password-42"  # noqa: S105


async def register(client: AsyncClient, username: str) -> dict:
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


async def test_bot_identity_secrets_revocation_and_owner_permissions(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    await register(client, "botowner")
    owner_cookies = dict(client.cookies)
    created = await client.post(
        "/api/bots",
        json={
            "username_base": "qa_tools",
            "display_name": "QA Tools",
            "about": "Fixture bot",
        },
    )
    assert created.status_code == 201, created.text
    bot, token = created.json()["bot"], created.json()["token"]
    assert bot["username"] == "qa_tools_bot"
    bot_id = bot["id"]
    stored = await db_session.get(ManagedBot, UUID(bot_id))
    assert token not in stored.token_hash
    assert len(stored.token_hash) == 64
    assert "token" not in (await client.get("/api/bots")).json()[0]
    profile = (await client.get("/api/users/qa_tools_bot")).json()
    assert profile["is_bot"] is True
    assert (
        await client.post(
            "/api/bots",
            json={
                "username_base": "qa_tools",
                "display_name": "Duplicate",
            },
        )
    ).status_code == 409
    assert (await client.get("/api/bots/check-username?username=qa_tools")).json()[
        "status"
    ] == "taken"
    assert (await client.get("/api/bots/check-username?username=%3Cbad%3E")).json()[
        "status"
    ] == "invalid"

    patch = {
        "commands": [{"command": "help", "description": "Help"}],
        "description": "Detailed bot description",
        "privacy_mode": False,
        "can_join_groups": False,
    }
    response = await client.patch(f"/api/bots/{bot_id}", json=patch)
    assert response.status_code == 200, response.text
    assert response.json()["commands"] == patch["commands"]
    profile = (await client.get("/api/users/qa_tools_bot")).json()
    assert profile["bot_commands"] == patch["commands"]
    assert profile["bot_description"] == patch["description"]
    assert (
        await client.patch(
            f"/api/bots/{bot_id}",
            json={
                "commands": [
                    {"command": "help", "description": "One"},
                    {"command": "help", "description": "Two"},
                ]
            },
        )
    ).status_code == 422
    assert (await client.patch(f"/api/bots/{bot_id}", json={"active": None})).status_code == 422
    runtime = {"Authorization": "Bearer " + token}
    assert (await client.get("/api/bot-api/me", headers=runtime)).status_code == 200
    rotated = await client.post(f"/api/bots/{bot_id}/token")
    assert rotated.status_code == 200, rotated.text
    assert (await client.get("/api/bot-api/me", headers=runtime)).status_code == 401
    runtime = {"Authorization": "Bearer " + rotated.json()["token"]}
    assert (await client.get("/api/bot-api/me", headers=runtime)).status_code == 200
    await client.patch(f"/api/bots/{bot_id}", json={"active": False})
    assert (await client.get("/api/bot-api/me", headers=runtime)).status_code == 403
    await client.patch(f"/api/bots/{bot_id}", json={"active": True})

    await register(client, "botoutsider")
    assert (await client.get("/api/bots")).json() == []
    for method, suffix in [("PATCH", ""), ("DELETE", ""), ("POST", "/token"), ("GET", "/revenue")]:
        response = await client.request(
            method,
            f"/api/bots/{bot_id}{suffix}",
            **({"json": {"display_name": "Stolen"}} if method == "PATCH" else {}),
        )
        assert response.status_code == 404
    client.cookies.clear()
    assert (await client.get("/api/bots", headers=runtime)).status_code == 401
    client.cookies.update(owner_cookies)
    assert (await client.delete(f"/api/bots/{bot_id}")).status_code == 200
    assert (await client.get("/api/bot-api/me", headers=runtime)).status_code == 401
    assert (await client.get("/api/bots")).json() == []


async def test_bot_withdrawals_never_create_stars_or_lose_the_remaining_balance(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner = await register(client, "botledger")
    response = await client.post(
        "/api/bots",
        json={
            "username_base": "qa_wallet",
            "display_name": "Wallet fixture",
        },
    )
    assert response.status_code == 201, response.text
    bot = response.json()["bot"]
    base = f"/api/bots/{bot['id']}"
    db_session.add(StarWallet(user_id=UUID(bot["user_id"]), balance=50))
    await db_session.commit()
    wallet = (await client.get("/api/stars/wallet")).json()["balance"]
    assert (await client.delete(base)).status_code == 409
    assert (await client.post(base + "/withdraw", json={"amount_stars": 0})).status_code == 422
    assert (await client.post(base + "/withdraw", json={"amount_stars": True})).status_code == 422
    first = await client.post(base + "/withdraw", json={"amount_stars": 40})
    assert first.status_code == 200, first.text
    assert first.json() == {"withdrawn": 40, "balance": 10}
    assert (await client.post(base + "/withdraw", json={"amount_stars": 40})).status_code == 409
    assert (await client.get("/api/stars/wallet")).json()["balance"] == wallet + 40
    summary = (await client.get(base + "/revenue")).json()
    assert summary["withdrawn_stars"] == 40
    assert summary["available_stars"] == 10
    assert (await client.post(base + "/withdraw", json={"amount_stars": 10})).status_code == 200
    assert (await client.get("/api/stars/wallet")).json()["balance"] == wallet + 50
    assert (await client.delete(base)).status_code == 200
    await db_session.refresh(await db_session.get(User, UUID(owner["id"])))
