"""End-to-end encryption key directory and ciphertext-relay support for GRAM secret chats.

The server's role in E2EE is deliberately minimal and blind:

* it stores each device's PUBLIC prekey bundle so others can start a session while the device is
  offline (X3DH);
* it hands out one-time prekeys one initiator at a time, consuming each atomically so the same
  prekey is never handed to two people;
* it relays opaque ciphertext as ordinary chat message content.

No private key and no plaintext ever passes through here. Everything is base64 public-key material
or ciphertext. This module owns the data contracts and the database logic; the thin HTTP endpoints
live in ``main.py`` next to the other chat routes and reuse the existing auth dependency.
"""

from __future__ import annotations

import base64
import binascii
import json
import re
import uuid
from datetime import UTC, datetime
from typing import Annotated

from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DeviceIdentity, OneTimePreKey

# GRAM clients emit standard base64. Key and signature fields also have fixed decoded sizes.
_B64 = re.compile(r"[A-Za-z0-9+/]+={0,2}")
_PUBLIC_KEY_BYTES = 32
_SIGNATURE_BYTES = 64
_GROUP_CHAIN_ID_BYTES = 16
_GCM_NONCE_BYTES = 12
_GCM_TAG_BYTES = 16
_MAX_WIRE_COUNTER = (1 << 32) - 1
_WIRE_VERSION = 1
MAX_KEY_B64 = 64
MAX_SIG_B64 = 128
MAX_ONE_TIME_PREKEYS_PER_DEVICE = 200
MAX_PREKEYS_PER_PUBLISH = 100


class PublishedPreKey(BaseModel):
    id: Annotated[int, Field(ge=0, le=2_147_483_647)]
    public_key: Annotated[str, Field(min_length=1, max_length=MAX_KEY_B64)]


class DeviceBundleUpload(BaseModel):
    """Everything a device publishes so others can begin an encrypted session with it."""

    device_public_id: Annotated[str, Field(min_length=1, max_length=64)]
    identity_dh_public: Annotated[str, Field(min_length=1, max_length=MAX_KEY_B64)]
    identity_signing_public: Annotated[str, Field(min_length=1, max_length=MAX_KEY_B64)]
    signed_prekey_id: Annotated[int, Field(ge=0, le=2_147_483_647)]
    signed_prekey_public: Annotated[str, Field(min_length=1, max_length=MAX_KEY_B64)]
    signed_prekey_signature: Annotated[str, Field(min_length=1, max_length=MAX_SIG_B64)]
    one_time_prekeys: Annotated[
        list[PublishedPreKey], Field(max_length=MAX_PREKEYS_PER_PUBLISH)
    ] = []


class PreKeyReplenish(BaseModel):
    one_time_prekeys: Annotated[
        list[PublishedPreKey], Field(min_length=1, max_length=MAX_PREKEYS_PER_PUBLISH)
    ]


class FetchedPreKeyBundle(BaseModel):
    """A single device's bundle as handed to an initiator, with one one-time prekey consumed."""

    user_id: uuid.UUID
    device_public_id: str
    identity_dh_public: str
    identity_signing_public: str
    signed_prekey_id: int
    signed_prekey_public: str
    signed_prekey_signature: str
    one_time_prekey_id: int | None = None
    one_time_prekey_public: str | None = None


class DeviceBundleList(BaseModel):
    devices: list[FetchedPreKeyBundle]


class PreKeyCount(BaseModel):
    device_public_id: str
    available_one_time_prekeys: int


def _base64_size(value: object) -> int:
    if not isinstance(value, str) or not _B64.fullmatch(value):
        return -1
    padded = value if value.endswith("=") else value + "=" * (-len(value) % 4)
    try:
        decoded = base64.b64decode(padded, validate=True)
    except binascii.Error:
        return -1
    return len(decoded) if base64.b64encode(decoded).decode("ascii") == padded else -1


def _wire_counter(value: object) -> bool:
    return type(value) is int and 0 <= value <= _MAX_WIRE_COUNTER


def _unique_json_object(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("duplicate encrypted envelope field")
    return result


def valid_ciphertext_envelope(content: str, *, is_group: bool, sender_id: uuid.UUID) -> bool:
    """Check v1 relay shape. Only recipients can verify ciphertext authenticity."""
    try:
        envelope = json.loads(content, object_pairs_hook=_unique_json_object)
    except ValueError, RecursionError:
        return False
    if (
        not isinstance(envelope, dict)
        or type(envelope.get("v")) is not int
        or envelope["v"] != _WIRE_VERSION
    ):
        return False
    if is_group:
        return _valid_group_envelope(envelope, sender_id)
    return _valid_pairwise_envelope(envelope)


def _valid_group_envelope(envelope: dict[str, object], sender_id: uuid.UUID) -> bool:
    if envelope.keys() != {"v", "t", "from", "msg"} or envelope["t"] != "gmsg":
        return False
    message = envelope["msg"]
    return (
        envelope["from"] == str(sender_id)
        and isinstance(message, dict)
        and message.keys() == {"chainId", "index", "ct", "sig", "nonce"}
        and _wire_counter(message["index"])
        and _base64_size(message["chainId"]) == _GROUP_CHAIN_ID_BYTES
        and _base64_size(message["ct"]) >= _GCM_TAG_BYTES
        and _base64_size(message["sig"]) == _SIGNATURE_BYTES
        and _base64_size(message["nonce"]) == _GCM_NONCE_BYTES
    )


def _valid_pairwise_envelope(envelope: dict[str, object]) -> bool:
    if envelope.keys() - {"prelude"} != {"v", "dh", "pn", "n", "ct"}:
        return False
    if "prelude" in envelope:
        prelude = envelope["prelude"]
        if (
            not isinstance(prelude, dict)
            or prelude.keys() - {"opk"} != {"ik", "ek", "spk"}
            or not all(_wire_counter(prelude[name]) for name in prelude.keys() & {"spk", "opk"})
            or not all(_base64_size(prelude[name]) == _PUBLIC_KEY_BYTES for name in ("ik", "ek"))
        ):
            return False
    return (
        _wire_counter(envelope["pn"])
        and _wire_counter(envelope["n"])
        and _base64_size(envelope["dh"]) == _PUBLIC_KEY_BYTES
        and _base64_size(envelope["ct"]) >= _GCM_TAG_BYTES
    )


def _validate_key_shapes(bundle: DeviceBundleUpload) -> None:
    public_keys = (
        bundle.identity_dh_public,
        bundle.identity_signing_public,
        bundle.signed_prekey_public,
    )
    if any(_base64_size(key) != _PUBLIC_KEY_BYTES for key in public_keys):
        raise ValueError("public keys must be 32-byte base64 values")
    if _base64_size(bundle.signed_prekey_signature) != _SIGNATURE_BYTES:
        raise ValueError("signed prekey signature must be a 64-byte base64 value")


async def publish_device_bundle(
    session: AsyncSession, user_id: uuid.UUID, bundle: DeviceBundleUpload
) -> DeviceIdentity:
    """Create or update a device's public bundle and merge in any new one-time prekeys.

    Idempotent per ``device_public_id``: re-publishing rotates the signed prekey and tops up the
    one-time pool without creating a duplicate device.
    """

    _validate_key_shapes(bundle)
    device = await session.scalar(
        select(DeviceIdentity)
        .where(
            DeviceIdentity.user_id == user_id,
            DeviceIdentity.device_public_id == bundle.device_public_id,
        )
        .with_for_update()
    )
    if device is None:
        device = DeviceIdentity(
            user_id=user_id,
            device_public_id=bundle.device_public_id,
            identity_dh_public=bundle.identity_dh_public,
            identity_signing_public=bundle.identity_signing_public,
            signed_prekey_id=bundle.signed_prekey_id,
            signed_prekey_public=bundle.signed_prekey_public,
            signed_prekey_signature=bundle.signed_prekey_signature,
        )
        session.add(device)
        await session.flush()
    else:
        # The identity keys are long-lived; only the signed prekey rotates. Refusing to change the
        # identity key here means a compromised session cannot silently swap a victim's identity.
        if (
            device.identity_dh_public != bundle.identity_dh_public
            or device.identity_signing_public != bundle.identity_signing_public
        ):
            raise ValueError("identity key cannot be changed for an existing device")
        if bundle.signed_prekey_id < device.signed_prekey_id or (
            bundle.signed_prekey_id == device.signed_prekey_id
            and (
                bundle.signed_prekey_public != device.signed_prekey_public
                or bundle.signed_prekey_signature != device.signed_prekey_signature
            )
        ):
            raise ValueError("signed prekey update must advance the key id")
        device.signed_prekey_id = bundle.signed_prekey_id
        device.signed_prekey_public = bundle.signed_prekey_public
        device.signed_prekey_signature = bundle.signed_prekey_signature
        device.updated_at = datetime.now(UTC)

    if bundle.one_time_prekeys:
        await _add_one_time_prekeys(session, device.id, bundle.one_time_prekeys)
    await session.commit()
    await session.refresh(device)
    return device


async def replenish_one_time_prekeys(
    session: AsyncSession,
    user_id: uuid.UUID,
    device_public_id: str,
    prekeys: list[PublishedPreKey],
) -> int:
    """Add new one-time prekeys to a device the caller owns. Returns available count afterwards."""

    device = await session.scalar(
        select(DeviceIdentity)
        .where(
            DeviceIdentity.user_id == user_id,
            DeviceIdentity.device_public_id == device_public_id,
        )
        .with_for_update()
    )
    if device is None:
        raise LookupError("device not found")
    await _add_one_time_prekeys(session, device.id, prekeys)
    await session.commit()
    return await _available_prekey_count(session, device.id)


async def _add_one_time_prekeys(
    session: AsyncSession, device_id: uuid.UUID, prekeys: list[PublishedPreKey]
) -> None:
    if any(_base64_size(prekey.public_key) != _PUBLIC_KEY_BYTES for prekey in prekeys):
        raise ValueError("one-time prekeys must be 32-byte base64 values")
    submitted = {prekey.id: prekey.public_key for prekey in prekeys}
    existing_ids = set(
        await session.scalars(
            select(OneTimePreKey.prekey_id).where(
                OneTimePreKey.device_id == device_id, OneTimePreKey.prekey_id.in_(submitted)
            )
        )
    )
    new_ids = submitted.keys() - existing_ids
    available = await _available_prekey_count(session, device_id)
    if available + len(new_ids) > MAX_ONE_TIME_PREKEYS_PER_DEVICE:
        raise ValueError("one-time prekey pool is full")
    # Re-uploading previously registered (including spent) IDs is idempotent.
    session.add_all(
        [
            OneTimePreKey(device_id=device_id, prekey_id=key_id, prekey_public=submitted[key_id])
            for key_id in new_ids
        ]
    )


async def _available_prekey_count(session: AsyncSession, device_id: uuid.UUID) -> int:
    count = await session.scalar(
        select(func.count())
        .select_from(OneTimePreKey)
        .where(
            OneTimePreKey.device_id == device_id,
            OneTimePreKey.claimed_at.is_(None),
        )
    )
    return int(count or 0)


async def _claim_one_time_prekey(
    session: AsyncSession, device_id: uuid.UUID, claimer_id: uuid.UUID
) -> OneTimePreKey | None:
    """Atomically hand out one unclaimed prekey, or None if the pool is empty.

    On PostgreSQL this uses ``FOR UPDATE SKIP LOCKED`` so two concurrent initiators never receive
    the same prekey. On SQLite (tests) locking is a no-op but the same transactional read-then-mark
    keeps single-writer correctness.
    """

    dialect = session.bind.dialect.name if session.bind is not None else ""
    query = (
        select(OneTimePreKey)
        .where(
            OneTimePreKey.device_id == device_id,
            # Account deletion nulls the owner reference; the timestamp keeps the key spent.
            OneTimePreKey.claimed_at.is_(None),
        )
        .order_by(OneTimePreKey.prekey_id)
        .limit(1)
    )
    if dialect == "postgresql":
        query = query.with_for_update(skip_locked=True)
    candidate = await session.scalar(query)
    if candidate is None:
        return None
    # Conditional UPDATE: only claim if still unclaimed, so a lost race marks nothing twice.
    result = await session.execute(
        update(OneTimePreKey)
        .where(OneTimePreKey.id == candidate.id, OneTimePreKey.claimed_at.is_(None))
        .values(claimed_by=claimer_id, claimed_at=datetime.now(UTC))
    )
    if result.rowcount == 0:
        return None
    await session.refresh(candidate)
    return candidate


async def fetch_and_consume_bundles(
    session: AsyncSession, target_user_id: uuid.UUID, claimer_id: uuid.UUID
) -> list[FetchedPreKeyBundle]:
    """Return every device bundle for a user, consuming one one-time prekey per device.

    Called by an initiator opening a secret chat. The consumption is what makes each one-time
    prekey single-use; when a device's pool is exhausted its bundle is still returned without a
    one-time prekey (weaker but still forward-secret via the signed prekey).
    """

    devices = (
        await session.scalars(
            select(DeviceIdentity).where(DeviceIdentity.user_id == target_user_id)
        )
    ).all()
    bundles: list[FetchedPreKeyBundle] = []
    for device in devices:
        claimed = await _claim_one_time_prekey(session, device.id, claimer_id)
        bundles.append(
            FetchedPreKeyBundle(
                user_id=target_user_id,
                device_public_id=device.device_public_id,
                identity_dh_public=device.identity_dh_public,
                identity_signing_public=device.identity_signing_public,
                signed_prekey_id=device.signed_prekey_id,
                signed_prekey_public=device.signed_prekey_public,
                signed_prekey_signature=device.signed_prekey_signature,
                one_time_prekey_id=claimed.prekey_id if claimed else None,
                one_time_prekey_public=claimed.prekey_public if claimed else None,
            )
        )
    await session.commit()
    return bundles


async def prekey_counts(session: AsyncSession, user_id: uuid.UUID) -> list[PreKeyCount]:
    """How many unclaimed one-time prekeys each of the caller's devices still has."""

    devices = (
        await session.scalars(select(DeviceIdentity).where(DeviceIdentity.user_id == user_id))
    ).all()
    counts: list[PreKeyCount] = [
        PreKeyCount(
            device_public_id=device.device_public_id,
            available_one_time_prekeys=await _available_prekey_count(session, device.id),
        )
        for device in devices
    ]
    return counts
