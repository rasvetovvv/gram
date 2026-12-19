"""Authenticator enrollment, TOTP verification and one-time recovery codes."""

import base64
import hashlib
import hmac
import secrets
from urllib.parse import quote, urlencode

from app.config import JWT_SECRET
from app.storage_crypto import seal_text, storage_key, unseal_text

PERIOD = 30
DIGITS = 6


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii")


def provisioning_uri(secret: str, username: str) -> str:
    query = urlencode({"secret": secret, "issuer": "GRAM", "digits": DIGITS, "period": PERIOD})
    return f"otpauth://totp/GRAM:{quote(username, safe='')}?{query}"


def _local_key() -> bytes:
    return hashlib.sha256(JWT_SECRET.encode()).digest()


def pack(value: str, scope: str) -> str:
    key = storage_key()
    prefix = "storage:" if key else "local:"
    return prefix + seal_text(value, f"two-factor/{scope}", key or _local_key())


def unpack(value: str, scope: str) -> str:
    if value.startswith("storage:"):
        key = storage_key()
        if key is None:
            raise ValueError("Two-factor storage key is unavailable")
        value = value.removeprefix("storage:")
    elif value.startswith("local:"):
        key = _local_key()
        value = value.removeprefix("local:")
    else:
        key = storage_key() or _local_key()
    return unseal_text(value, f"two-factor/{scope}", key)


def code_at(secret: str, counter: int) -> str:
    digest = hmac.digest(base64.b32decode(secret), counter.to_bytes(8, "big"), "sha1")
    offset = digest[-1] & 15
    value = int.from_bytes(digest[offset : offset + 4], "big") & 0x7FFFFFFF
    return str(value % 10**DIGITS).zfill(DIGITS)


def verify(secret: str, code: str, timestamp: float, last_counter: int = -1) -> int | None:
    if len(code) != DIGITS or not code.isascii() or not code.isdigit():
        return None
    center = int(timestamp) // PERIOD
    for counter in (center, center - 1, center + 1):
        if counter > last_counter and hmac.compare_digest(code_at(secret, counter), code):
            return counter
    return None


def new_recovery_codes() -> list[str]:
    return [secrets.token_hex(8).upper() for _ in range(8)]


def recovery_digest(code: str) -> str:
    return hashlib.sha256(code.strip().upper().encode()).hexdigest()
