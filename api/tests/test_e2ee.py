"""End-to-end encryption key directory and secret-chat blindness tests.

These prove the server behaves as a blind relay: it stores only public key material, hands each
one-time prekey to exactly one initiator, and never keeps a readable copy of a secret-chat body.
"""

from __future__ import annotations

import asyncio
import base64
import json
import uuid
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app import main as main_module
from app.config import DEMO_PASSWORD
from app.e2ee import (
    DeviceBundleUpload,
    PublishedPreKey,
    fetch_and_consume_bundles,
    publish_device_bundle,
)
from app.models import (
    AuthIdentity,
    ChatMember,
    Message,
    Notification,
    NotificationKind,
    OneTimePreKey,
    User,
)
from app.security import hash_password


def _b64(seed: int, length: int = 32) -> str:
    return base64.b64encode(bytes((seed + i) % 256 for i in range(length))).decode()


def _bundle(device_id: str, prekey_ids: list[int]) -> DeviceBundleUpload:
    return DeviceBundleUpload(
        device_public_id=device_id,
        identity_dh_public=_b64(1),
        identity_signing_public=_b64(2),
        signed_prekey_id=1,
        signed_prekey_public=_b64(3),
        signed_prekey_signature=_b64(4, 64),
        one_time_prekeys=[PublishedPreKey(id=i, public_key=_b64(10 + i)) for i in prekey_ids],
    )


def _pairwise_ciphertext() -> str:
    return json.dumps(
        {
            "v": 1,
            "prelude": {"ik": _b64(2), "ek": _b64(3), "spk": 1, "opk": 4},
            "dh": _b64(5),
            "pn": 0,
            "n": 0,
            "ct": _b64(6, 40),
        }
    )


def _group_ciphertext(sender: uuid.UUID) -> str:
    return json.dumps(
        {
            "v": 1,
            "t": "gmsg",
            "from": str(sender),
            "msg": {
                "chainId": _b64(1, 16),
                "index": 0,
                "ct": _b64(2, 40),
                "sig": _b64(3, 64),
                "nonce": _b64(4, 12),
            },
        }
    )


async def _login(client: AsyncClient, identifier: str) -> None:
    response = await client.post(
        "/api/auth/login", json={"identifier": identifier, "password": DEMO_PASSWORD}
    )
    assert response.status_code == 200, response.text


async def _user_id(session: AsyncSession, username: str) -> uuid.UUID:
    found = await session.scalar(select(User).where(User.username == username))
    assert found is not None
    return found.id


@pytest.mark.asyncio
async def test_publish_bundle_stores_only_public_material(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await _login(client, "leon")
    response = await client.put(
        "/api/e2ee/devices", json=_bundle("device-a", [1, 2, 3]).model_dump()
    )
    assert response.status_code == 200, response.text
    async with session_factory() as session:
        keys = (await session.scalars(select(OneTimePreKey.prekey_public))).all()
        assert len(keys) == 3
        # Every stored value is base64 public key material — no private key column exists at all.
        for value in keys:
            base64.b64decode(value)


@pytest.mark.asyncio
async def test_fetch_consumes_one_time_prekey_exactly_once(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    # Bob (artem) publishes a bundle with two one-time prekeys.
    async with session_factory() as session:
        bob = await _user_id(session, "artem")
        await publish_device_bundle(session, bob, _bundle("bob-device", [1, 2]))

    await _login(client, "leon")
    unavailable = await client.post("/api/e2ee/sessions/artem")
    assert unavailable.status_code == 403
    chat = await client.post("/api/chats/secret/artem")
    assert chat.status_code == 200, chat.text
    first = await client.post("/api/e2ee/sessions/artem")
    assert first.status_code == 200, first.text
    otk1 = first.json()["devices"][0]["one_time_prekey_id"]
    assert otk1 in (1, 2)

    second = await client.post("/api/e2ee/sessions/artem")
    assert second.status_code == 200, second.text
    otk2 = second.json()["devices"][0]["one_time_prekey_id"]
    assert otk2 in (1, 2)
    assert otk1 != otk2  # a distinct prekey handed out each time

    # Third fetch: pool exhausted, bundle still returned but without a one-time prekey.
    third = await client.post("/api/e2ee/sessions/artem")
    assert third.status_code == 200, third.text
    assert third.json()["devices"][0]["one_time_prekey_id"] is None


@pytest.mark.asyncio
async def test_concurrent_fetches_never_hand_out_the_same_prekey(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        bob = await _user_id(session, "artem")
        alice = await _user_id(session, "leon")
        await publish_device_bundle(session, bob, _bundle("bob-device", [1, 2, 3, 4, 5, 6]))

    async def claim() -> int | None:
        async with session_factory() as session:
            bundles = await fetch_and_consume_bundles(session, bob, alice)
            return bundles[0].one_time_prekey_id

    results = await asyncio.gather(*(claim() for _ in range(6)))
    claimed = [value for value in results if value is not None]
    # No prekey id is handed out twice even under concurrent claims.
    assert len(claimed) == len(set(claimed))


@pytest.mark.asyncio
async def test_consumed_prekey_stays_spent_when_claiming_account_is_removed(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        bob = await _user_id(session, "artem")
        alice = await _user_id(session, "leon")
        maya = await _user_id(session, "maya")
        await publish_device_bundle(session, bob, _bundle("bob-device", [1]))
        claimed = await fetch_and_consume_bundles(session, bob, alice)
        assert claimed[0].one_time_prekey_id == 1
        prekey = await session.scalar(select(OneTimePreKey))
        assert prekey is not None
        assert prekey.claimed_at is not None
        # The user foreign key uses ON DELETE SET NULL.
        prekey.claimed_by = None
        await session.commit()
        await publish_device_bundle(session, bob, _bundle("bob-device", [1]))
        after_removal = await fetch_and_consume_bundles(session, bob, maya)
        assert after_removal[0].one_time_prekey_id is None


@pytest.mark.asyncio
async def test_secret_chat_stores_ciphertext_verbatim_and_no_plaintext_preview(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await _login(client, "leon")
    chat = await client.post("/api/chats/secret/artem")
    assert chat.status_code == 200, chat.text
    chat_id = chat.json()["id"]

    # The relay keeps the v1 envelope byte-for-byte and omits it from notifications.
    ciphertext = _pairwise_ciphertext()
    path = f"/api/chats/{chat_id}/messages"
    payload = {"content": ciphertext, "client_message_id": str(uuid.uuid4())}
    sent = await client.post(path, json=payload)
    assert sent.status_code == 201, sent.text
    assert sent.json()["content"] == ciphertext  # relayed verbatim
    replay = await client.post(path, json=payload)
    assert replay.status_code == 201
    assert replay.json()["id"] == sent.json()["id"]

    async with session_factory() as session:
        stored = await session.scalar(
            select(Message).where(
                Message.chat_id == uuid.UUID(chat_id),
                Message.is_service.is_(False),
            )
        )
        assert stored is not None
        assert stored.content == ciphertext  # server keeps only the ciphertext

        # The recipient's notification preview must say "encrypted", never the ciphertext.
        note = await session.scalar(
            select(Notification).where(Notification.kind == NotificationKind.MESSAGE)
        )
        assert note is not None
        assert ciphertext not in note.text
        assert "Зашифрованное сообщение" in note.text


@pytest.mark.asyncio
async def test_secret_group_hides_plaintext_preview_and_sets_flag(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await _login(client, "leon")
    created = await client.post(
        "/api/chats/groups",
        json={"title": "Тайный круг", "members": ["artem"], "is_secret": True},
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["is_secret"] is True
    assert body["is_group"] is True
    chat_id = body["id"]

    async with session_factory() as session:
        ciphertext = _group_ciphertext(await _user_id(session, "leon"))
    roster = await client.get(f"/api/chats/{chat_id}/members")
    assert roster.status_code == 200, roster.text
    sent = await client.post(
        f"/api/chats/{chat_id}/messages",
        json={"content": ciphertext, "group_revision": roster.json()["revision"]},
    )
    assert sent.status_code == 201, sent.text
    assert sent.json()["content"] == ciphertext  # relayed verbatim

    async with session_factory() as session:
        note = await session.scalar(
            select(Notification).where(Notification.kind == NotificationKind.MESSAGE)
        )
        assert note is not None
        assert ciphertext not in note.text
        assert "Зашифрованное сообщение" in note.text


@pytest.mark.asyncio
async def test_secret_group_cannot_be_public(client: AsyncClient) -> None:
    await _login(client, "leon")
    response = await client.post(
        "/api/chats/groups",
        json={"title": "x", "members": ["artem"], "is_secret": True, "is_public": True},
    )
    assert response.status_code == 400
    created = await client.post(
        "/api/chats/groups", json={"title": "x", "members": ["artem"], "is_secret": True}
    )
    assert created.status_code == 201, created.text
    chat_id = created.json()["id"]
    opened = await client.patch(f"/api/chats/{chat_id}/access", json={"is_public": True})
    assert opened.status_code == 409
    assert (await client.post(f"/api/chats/{chat_id}/invite")).status_code == 409


@pytest.mark.asyncio
async def test_secret_group_requires_fresh_keys_after_membership_changes(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await _login(client, "leon")
    created = await client.post(
        "/api/chats/groups", json={"title": "x", "members": ["artem"], "is_secret": True}
    )
    assert created.status_code == 201, created.text
    chat_id = created.json()["id"]
    members_url = f"/api/chats/{chat_id}/members"
    messages_url = f"/api/chats/{chat_id}/messages"
    before = (await client.get(members_url)).json()["revision"]
    removed = await client.delete(f"{members_url}/artem")
    assert removed.status_code == 200, removed.text
    async with session_factory() as session:
        ciphertext = _group_ciphertext(await _user_id(session, "leon"))
        session.add(
            AuthIdentity(
                user_id=await _user_id(session, "artem"),
                email="artem@example.test",
                password_hash=hash_password(DEMO_PASSWORD),
                email_verified=True,
            )
        )
        await session.commit()
    stale = await client.post(messages_url, json={"content": ciphertext, "group_revision": before})
    assert stale.status_code == 409

    await _login(client, "artem")
    assert (await client.get(members_url)).status_code == 403
    assert (await client.get(messages_url)).status_code == 403
    await _login(client, "leon")
    added = await client.post(members_url, json={"members": ["artem"]})
    assert added.status_code == 200, added.text
    after = (await client.get(members_url)).json()["revision"]
    assert before != after
    sent = await client.post(messages_url, json={"content": ciphertext, "group_revision": after})
    assert sent.status_code == 201, sent.text


@pytest.mark.asyncio
async def test_group_socket_fanout_stops_when_membership_is_removed(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _login(client, "leon")
    created = await client.post(
        "/api/chats/groups", json={"title": "x", "members": ["artem"], "is_secret": True}
    )
    assert created.status_code == 201, created.text
    chat_id = uuid.UUID(created.json()["id"])
    async with session_factory() as session:
        artem = await _user_id(session, "artem")

    # A separate manager represents a worker other than the one handling the removal.
    monkeypatch.setattr(main_module, "SessionFactory", session_factory)
    other_worker = main_module.ChatConnectionManager()
    socket = AsyncMock()
    await other_worker.connect(chat_id, socket, artem)
    await other_worker.broadcast(chat_id, {"type": "typing"})
    socket.send_json.assert_awaited_once_with({"type": "typing"})

    removed = await client.delete(f"/api/chats/{chat_id}/members/artem")
    assert removed.status_code == 200, removed.text
    await other_worker.broadcast(chat_id, {"type": "typing"})
    assert socket.send_json.await_count == 1
    socket.close.assert_awaited_once_with(code=4403, reason="Нет доступа к чату")


@pytest.mark.asyncio
async def test_secret_chats_accept_only_encrypted_text(client: AsyncClient, tmp_path: Path) -> None:
    await _login(client, "leon")
    opened = await client.post("/api/chats/secret/artem")
    assert opened.status_code == 200, opened.text
    secret = f"/api/chats/{opened.json()['id']}"
    direct_chat = await client.post("/api/chats/direct/artem")
    assert direct_chat.status_code == 200, direct_chat.text
    direct = f"/api/chats/{direct_chat.json()['id']}"

    assert (await client.post(f"{secret}/messages", json={"content": "hello"})).status_code == 422
    encrypted = await client.post(f"{secret}/messages", json={"content": _pairwise_ciphertext()})
    assert encrypted.status_code == 201, encrypted.text
    plain = await client.post(f"{direct}/messages", json={"content": "hello"})
    assert plain.status_code == 201, plain.text

    edit = await client.patch(
        f"{secret}/messages/{encrypted.json()['id']}", json={"content": "hello again"}
    )
    assert edit.status_code == 400
    for source, message_id, target in (
        (secret, encrypted.json()["id"], direct_chat.json()["id"]),
        (direct, plain.json()["id"], opened.json()["id"]),
    ):
        forward = await client.post(
            f"{source}/messages/forward", json={"message_ids": [message_id], "chat_ids": [target]}
        )
        assert forward.status_code == 400
    media = await client.post(
        f"{secret}/messages/media", files={"file": ("note.txt", b"hello", "text/plain")}
    )
    assert media.status_code == 400
    assert not (tmp_path / "media").exists()
    assert (await client.post(f"{secret}/gifts", json={"slug": "gift"})).status_code == 400

    history = await client.get(f"{secret}/messages")
    messages = [row["content"] for row in history.json() if not row["service"]]
    assert messages == [_pairwise_ciphertext()]


@pytest.mark.asyncio
async def test_background_secret_history_read_preserves_unread_state(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await _login(client, "leon")
    opened = await client.post("/api/chats/secret/artem")
    chat_id = uuid.UUID(opened.json()["id"])
    async with session_factory() as session:
        session.add(
            Message(
                chat_id=chat_id,
                sender_id=await _user_id(session, "artem"),
                content=_pairwise_ciphertext(),
            )
        )
        leon = await _user_id(session, "leon")
        await session.commit()
    read_marker = select(ChatMember.last_read_at).where(
        ChatMember.chat_id == chat_id, ChatMember.user_id == leon
    )
    messages_url = f"/api/chats/{chat_id}/messages"
    background = await client.get(messages_url, params={"mark_read": "false"})
    assert background.status_code == 200, background.text
    assert any(item["content"] == _pairwise_ciphertext() for item in background.json())
    async with session_factory() as session:
        assert (await session.scalar(read_marker)) is None
    assert (await client.get(messages_url)).status_code == 200
    async with session_factory() as session:
        assert (await session.scalar(read_marker)) is not None


@pytest.mark.asyncio
async def test_bundle_rejects_non_base64_key_material(
    client: AsyncClient,
) -> None:
    await _login(client, "leon")
    bad = _bundle("device-x", [1]).model_dump()
    bad["identity_dh_public"] = "not base64 !!!"
    response = await client.put("/api/e2ee/devices", json=bad)
    assert response.status_code == 400
    bad["identity_dh_public"] = _b64(1, 31)
    assert (await client.put("/api/e2ee/devices", json=bad)).status_code == 400


@pytest.mark.asyncio
async def test_identity_key_cannot_be_swapped_on_existing_device(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        bob = await _user_id(session, "artem")
        await publish_device_bundle(session, bob, _bundle("bob-device", [1]))
        swapped = _bundle("bob-device", [2])
        swapped_dict = swapped.model_dump()
        swapped_dict["identity_dh_public"] = _b64(99)
        with pytest.raises(ValueError, match="identity key"):
            await publish_device_bundle(session, bob, DeviceBundleUpload(**swapped_dict))


@pytest.mark.asyncio
async def test_old_bundle_does_not_replace_a_rotated_signed_prekey(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with session_factory() as session:
        bob = await _user_id(session, "artem")
        base = _bundle("bob-device", [1])
        await publish_device_bundle(session, bob, base)
        rotated = base.model_copy(update={"signed_prekey_id": 2, "signed_prekey_public": _b64(19)})
        await publish_device_bundle(session, bob, rotated)
        with pytest.raises(ValueError, match="advance the key id"):
            await publish_device_bundle(session, bob, base)
