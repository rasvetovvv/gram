from __future__ import annotations

import base64
from datetime import datetime, timedelta
from io import BytesIO
from pathlib import Path
from uuid import UUID

import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app import config
from app.models import AuthIdentity, Gift, GiftModel, Post, User, utcnow
from app.seed import ensure_official_account
from app.storage_crypto import FILE_MAGIC, TEXT_PREFIX

TEST_PASSWORD = "local-fixture-password-42"  # noqa: S105


@pytest.fixture(autouse=True)
def configured_storage(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        config, "STORAGE_ENCRYPTION_KEY", base64.b64encode(bytes(range(32))).decode()
    )
    monkeypatch.setattr(config, "REQUIRE_STORAGE_ENCRYPTION", True)


async def register(client: AsyncClient, username: str) -> None:
    client.cookies.clear()
    response = await client.post(
        "/api/auth/register",
        json={
            "username": username,
            "email": f"{username}@example.net",
            "display_name": username,
            "password": TEST_PASSWORD,
        },
    )
    assert response.status_code == 201


async def login(client: AsyncClient, username: str) -> None:
    client.cookies.clear()
    response = await client.post(
        "/api/auth/login", json={"identifier": username, "password": TEST_PASSWORD}
    )
    assert response.status_code == 200


def picture() -> bytes:
    data = BytesIO()
    Image.new("RGB", (40, 35), "blue").save(data, "PNG")
    return data.getvalue()


async def test_chat_media_authorizes_members_and_seals_disk_and_caption(
    client: AsyncClient,
    db_session: AsyncSession,
    tmp_path: Path,
) -> None:
    await register(client, "attachreader")
    await register(client, "attachsender")
    chat_id = (await client.post("/api/chats/direct/attachreader")).json()["id"]
    caption = "Private caption for storage test"
    image = picture()
    sent = await client.post(
        f"/api/chats/{chat_id}/messages/media",
        files={
            "file": ("image.png", image, "image/png"),
        },
        data={"caption": caption},
    )
    assert sent.status_code == 201
    path = sent.json()["media_url"]
    message_id = sent.json()["id"]
    sealed = (tmp_path / "media" / "chats" / path.rsplit("/", 1)[1]).read_bytes()
    assert sealed.startswith(FILE_MAGIC)
    assert image not in sealed
    encrypted = (
        await db_session.execute(
            text("SELECT content FROM messages WHERE id = :id"),
            {
                "id": UUID(message_id).hex,
            },
        )
    ).scalar_one()
    assert encrypted.startswith(TEXT_PREFIX)
    assert caption not in encrypted
    client.cookies.clear()
    assert (await client.get(path)).status_code == 401
    await register(client, "attachoutside")
    denied = await client.get(path)
    assert denied.status_code == 404
    assert denied.headers["cache-control"] == "private, no-store"
    await login(client, "attachreader")
    result = await client.get(path, headers={"Range": "bytes=4-20"})
    assert result.status_code == 206
    assert result.content == image[4:21]
    assert result.headers["cache-control"] == "private, no-store"
    assert (await client.head(path)).headers["content-length"] == str(len(image))
    assert (await client.get(f"/api/chats/{chat_id}/messages")).json()[-1]["content"] == caption
    assert (await client.delete(f"/api/chats/{chat_id}/messages/{message_id}")).status_code == 200
    assert (await client.get(path)).status_code == 404


async def test_post_gallery_preview_private_access_and_encrypted_search(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    await register(client, "postviewer")
    await register(client, "postauthor")
    image = picture()
    url = (
        await client.post("/api/feed/media", files={"file": ("image.png", image, "image/png")})
    ).json()["url"]
    assert (await client.get(url)).content == image
    await login(client, "postviewer")
    assert (await client.get(url)).status_code == 404
    await login(client, "postauthor")
    published = await client.post(
        "/api/feed",
        json={
            "content": "Encrypted #phototest published post",
            "image_urls": ["https://example.net/image", url],
        },
    )
    assert published.status_code == 201
    post_id = UUID(published.json()["id"])
    raw = (
        await db_session.execute(
            text("SELECT content FROM posts WHERE id = :id"), {"id": post_id.hex}
        )
    ).scalar_one()
    assert raw.startswith(TEXT_PREFIX)
    assert "phototest" not in raw
    assert (await db_session.get(Post, post_id)).content_length == len(
        "Encrypted #phototest published post"
    )
    await login(client, "postviewer")
    assert (await client.get(url)).content == image
    found = await client.get("/api/feed", params={"q": "PHOTOTEST", "hashtag": "phototest"})
    assert str(post_id) in {item["id"] for item in found.json()}
    await login(client, "postauthor")
    assert (
        await client.patch("/api/users/me/settings", json={"private_account": True})
    ).status_code == 200
    await login(client, "postviewer")
    assert (await client.get(url)).status_code == 404
    assert str(post_id) not in {
        item["id"] for item in (await client.get("/api/feed", params={"q": "phototest"})).json()
    }


async def test_system_account_is_idempotent_and_sends_login_notices(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    official = await ensure_official_account(db_session)
    await db_session.commit()
    assert official.id == (await ensure_official_account(db_session)).id
    assert await db_session.get(AuthIdentity, official.id) is None
    assert not official.is_admin
    assert await db_session.scalar(select(User.id).where(User.username == "gram")) == official.id
    await db_session.commit()
    await register(client, "securityreader")
    await login(client, "securityreader")
    chats = (await client.get("/api/chats")).json()
    official_chat = next(
        chat for chat in chats if (chat.get("participant") or {}).get("username") == "gram"
    )
    messages = (await client.get(f"/api/chats/{official_chat['id']}/messages")).json()
    assert any("Добро пожаловать" in msg["content"] for msg in messages)
    assert any("Новый вход" in msg["content"] for msg in messages)


async def test_only_upgraded_gifts_transfer_for_25_stars_through_chat_and_profile(
    client: AsyncClient,
) -> None:
    await register(client, "firstgiftowner")
    await register(client, "giftrecipient")
    await register(client, "giftoutsider")
    await login(client, "firstgiftowner")
    assert (await client.post("/api/stars/top-up", json={"amount": 2000})).is_success
    design = (await client.get("/api/gifts/catalog/santa-hat")).json()
    bought = await client.post("/api/gifts/purchase", json={"slug": design["slug"]})
    assert bought.status_code == 201
    gift = bought.json()["gifts"][0]
    balance = (await client.get("/api/stars/wallet")).json()["balance"]
    chat_id = (await client.post("/api/chats/direct/giftrecipient")).json()["id"]
    transfer = f"/api/chats/{chat_id}/gifts/{gift['id']}/transfer"
    assert (await client.post(transfer, json={"to_username": "giftrecipient"})).status_code == 409
    assert (await client.get("/api/stars/wallet")).json()["balance"] == balance
    upgrade = await client.post(f"/api/gifts/{gift['id']}/upgrade")
    assert upgrade.status_code == 200, upgrade.text
    balance -= design["upgrade_price_stars"]
    assert (await client.post(transfer, json={"to_username": "giftoutsider"})).status_code == 404
    card = await client.post(transfer, json={"to_username": "giftrecipient"})
    assert card.status_code == 201
    assert card.json()["gift"]["id"] == gift["id"]
    assert (await client.post(transfer, json={"to_username": "giftrecipient"})).status_code == 403
    assert (await client.get("/api/stars/wallet")).json()["balance"] == balance - 25
    await login(client, "giftrecipient")
    collection = (await client.get("/api/gifts", params={"owner": "giftrecipient"})).json()
    assert gift["id"] in {item["id"] for item in collection}
    recipient_balance = (await client.get("/api/stars/wallet")).json()["balance"]
    moved = await client.post(
        f"/api/gifts/{gift['id']}/transfer", json={"to_username": "giftoutsider"}
    )
    assert moved.status_code == 200
    assert moved.json()["serial_number"] == gift["serial_number"]
    assert (await client.get("/api/stars/wallet")).json()["balance"] == recipient_balance - 25
    direct = (await client.post("/api/chats/direct/giftoutsider")).json()["id"]
    window = (await client.get(f"/api/chats/{direct}/messages")).json()
    assert any((item.get("gift") or {}).get("id") == gift["id"] for item in window)


async def test_unlimited_regular_gifts_can_be_exchanged_or_deleted_by_the_owner(  # noqa: PLR0915
    client: AsyncClient, db_session: AsyncSession,
) -> None:
    await register(client, "presentbuyer")
    assert (await client.post("/api/stars/top-up", json={"amount": 200})).is_success
    before = (await client.get("/api/stars/wallet")).json()["balance"]
    design = (await client.get("/api/gifts/catalog/regular-heart")).json()
    assert design["remaining"] is None
    assert not design["sold_out"]
    assert not design["can_upgrade"]
    assert design["price_stars"] == 15
    bought = await client.post("/api/gifts/purchase", json={"slug": "regular-heart", "quantity": 4})
    assert bought.status_code == 201, bought.text
    purchase = bought.json()
    assert purchase["spent_stars"] == 60
    gifts = purchase["gifts"]
    assert len({gift["id"] for gift in gifts}) == 4
    assert all(gift["can_discard"] and gift["exchange_stars"] == 14 for gift in gifts)
    assert (await client.get("/api/stars/wallet")).json()["balance"] == before - 60

    original = await db_session.get(GiftModel, UUID(design["id"]))
    assert original is not None
    original.price_stars = 25
    expired = await db_session.get(Gift, UUID(gifts[1]["id"]))
    assert expired is not None
    expired.received_at = utcnow() - timedelta(days=14)
    await db_session.commit()
    gift, too_old, discarded, last = (f"/api/gifts/{item['id']}" for item in gifts)
    await register(client, "presentvisitor")
    public = (await client.get(gift)).json()
    assert not public["can_discard"]
    assert public["exchange_stars"] is None
    assert (await client.delete(gift)).status_code == 403
    assert (await client.post(f"{gift}/exchange")).status_code == 403

    await login(client, "presentbuyer")
    assert (await client.post(f"{gift}/upgrade")).status_code == 409
    transfer = await client.post(f"{gift}/transfer", json={"to_username": "presentvisitor"})
    assert transfer.status_code == 409
    assert (await client.put(f"{gift}/listing", json={"price_stars": 14})).status_code == 409
    assert (await client.post(f"{too_old}/exchange")).status_code == 409
    exchange = await client.post(f"{gift}/exchange")
    assert exchange.status_code == 200, exchange.text
    assert exchange.json() == {"credited_stars": 14, "balance": before - 60 + 14}
    assert (await client.post(f"{gift}/exchange")).status_code == 404
    assert (await client.delete(discarded)).status_code == 204
    assert (await client.delete(too_old)).status_code == 204
    assert (await client.delete(last)).status_code == 204
    assert (await client.get(discarded)).status_code == 404
    assert (await client.get("/api/stars/wallet")).json()["balance"] == before - 60 + 14
    next_purchase = await client.post("/api/gifts/purchase", json={"slug": "regular-heart"})
    assert next_purchase.status_code == 201, next_purchase.text
    new = next_purchase.json()["gifts"][0]
    assert new["serial_number"] > gifts[-1]["serial_number"]
    assert new["exchange_stars"] == 24
    deadline = datetime.fromisoformat(new["exchange_until"])
    assert deadline - datetime.fromisoformat(new["received_at"]) == timedelta(days=14)


async def test_buying_multiple_regular_gifts_in_chat_credits_the_recipient(
    client: AsyncClient,
) -> None:
    await register(client, "presentvisitor")
    await register(client, "presentbuyer")
    assert (await client.post("/api/stars/top-up", json={"amount": 1000})).is_success
    before = (await client.get("/api/stars/wallet")).json()["balance"]
    chat_id = (await client.post("/api/chats/direct/presentvisitor")).json()["id"]
    sent = await client.post(
        f"/api/chats/{chat_id}/gifts", json={"slug": "regular-bear", "quantity": 30},
    )
    assert sent.status_code == 201, sent.text
    assert (await client.get("/api/stars/wallet")).json()["balance"] == before - 450
    over_limit = await client.post(
        f"/api/chats/{chat_id}/gifts", json={"slug": "regular-bear", "quantity": 101},
    )
    assert over_limit.status_code == 422
    await login(client, "presentvisitor")
    messages = (await client.get(f"/api/chats/{chat_id}/messages")).json()
    bears = [msg["gift"] for msg in messages if (msg.get("gift") or {}).get("name") == "Teddy Bear"]
    assert len({gift["id"] for gift in bears}) == 30
    received = await client.post(f"/api/gifts/{bears[0]['id']}/exchange")
    assert received.status_code == 200, received.text
    assert received.json()["credited_stars"] == 14
