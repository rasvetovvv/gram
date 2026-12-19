"""Server-side authenticated encryption for stored messages and uploaded files."""

from __future__ import annotations

import base64
import binascii
import os
import secrets
import struct
from collections.abc import Iterator
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import BinaryIO

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from sqlalchemy import Text
from sqlalchemy.types import TypeDecorator

from app import config

TEXT_PREFIX = "\x1egram.storage.v1:"
FILE_MAGIC = b"GRAMENC1"
FILE_HEADER = struct.Struct(">8s16sQ")
CHUNK_SIZE = 256 * 1024
KEY_BYTES = 32
NONCE_BYTES = 12
TAG_BYTES = 16


@lru_cache(maxsize=4)
def _decode_key(encoded: str) -> bytes:
    try:
        key = base64.b64decode(encoded, validate=True)
    except binascii.Error as exc:
        raise RuntimeError("Invalid storage encryption key") from exc
    if len(key) != KEY_BYTES:
        raise RuntimeError("Storage encryption requires a base64-encoded 32-byte key")
    return key


def storage_key() -> bytes | None:
    if config.STORAGE_ENCRYPTION_KEY:
        return _decode_key(config.STORAGE_ENCRYPTION_KEY)
    if config.REQUIRE_STORAGE_ENCRYPTION:
        raise RuntimeError("STORAGE_ENCRYPTION_KEY is required")
    return None


def _derive(key: bytes, purpose: bytes, salt: bytes | None = None) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=KEY_BYTES, salt=salt, info=purpose).derive(key)


@lru_cache(maxsize=16)
def _text_cipher(key: bytes, scope: str) -> AESGCM:
    return AESGCM(_derive(key, b"GRAM storage text v1/" + scope.encode()))


def seal_text(value: str, scope: str, key: bytes) -> str:
    nonce = secrets.token_bytes(NONCE_BYTES)
    encrypted = _text_cipher(key, scope).encrypt(nonce, value.encode(), None)
    return TEXT_PREFIX + base64.b64encode(nonce + encrypted).decode("ascii")


def unseal_text(value: str, scope: str, key: bytes) -> str:
    if not value.startswith(TEXT_PREFIX):
        raise ValueError("Invalid encrypted text")
    payload = base64.b64decode(value[len(TEXT_PREFIX) :], validate=True)
    return _text_cipher(key, scope).decrypt(payload[:NONCE_BYTES], payload[NONCE_BYTES:], None).decode()


class EncryptedText(TypeDecorator[str]):
    """Existing plaintext rows stay readable during the online migration."""

    impl = Text
    cache_ok = True

    def __init__(self, scope: str) -> None:
        super().__init__()
        self.scope = scope

    def process_bind_param(self, value: str | None, _dialect: object) -> str | None:
        key = storage_key()
        return seal_text(value, self.scope, key) if value is not None and key else value

    def process_result_value(self, value: str | None, _dialect: object) -> str | None:
        if value is None or not value.startswith(TEXT_PREFIX):
            return value
        key = storage_key()
        if key is None:
            raise RuntimeError("Cannot decrypt stored data without its storage key")
        return unseal_text(value, self.scope, key)


def _file_cipher(key: bytes, salt: bytes) -> AESGCM:
    return AESGCM(_derive(key, b"GRAM storage file v1", salt))


def _nonce(counter: int) -> bytes:
    return counter.to_bytes(NONCE_BYTES, "big")


def _file_context(path: Path) -> bytes:
    return f"{path.parent.name}/{path.name}".encode()


def write_upload(path: Path, payload: bytes) -> None:
    """Write ciphertext atomically without creating a plaintext file in the media volume."""
    key = storage_key()
    path.parent.mkdir(parents=True, exist_ok=True)
    stage: Path | None = None
    try:
        with NamedTemporaryFile(dir=path.parent, delete=False, prefix=".pending-") as handle:
            stage = Path(handle.name)
            if key is None:
                handle.write(payload)
            else:
                salt = secrets.token_bytes(16)
                cipher = _file_cipher(key, salt)
                header = FILE_HEADER.pack(FILE_MAGIC, salt, len(payload))
                tag = cipher.encrypt(_nonce(0), b"", header + _file_context(path))
                handle.write(header + tag)
                for counter, offset in enumerate(range(0, len(payload), CHUNK_SIZE), start=1):
                    chunk = payload[offset : offset + CHUNK_SIZE]
                    handle.write(cipher.encrypt(_nonce(counter), chunk, tag))
        stage.replace(path)
    finally:
        if stage is not None:
            stage.unlink(missing_ok=True)


@dataclass(frozen=True)
class EncryptedFile:
    path: Path
    size: int
    cipher: AESGCM
    tag: bytes

    def chunks(self, start: int, end: int) -> Iterator[bytes]:
        """Decrypt only the authenticated records intersecting the requested byte range."""
        with self.path.open("rb") as handle:
            first = start // CHUNK_SIZE
            handle.seek(FILE_HEADER.size + TAG_BYTES + first * (CHUNK_SIZE + TAG_BYTES))
            for index in range(first, (end + CHUNK_SIZE - 1) // CHUNK_SIZE):
                offset = index * CHUNK_SIZE
                length = min(CHUNK_SIZE, self.size - offset)
                sealed = handle.read(length + TAG_BYTES)
                chunk = self.cipher.decrypt(_nonce(index + 1), sealed, self.tag)
                yield chunk[max(0, start - offset) : min(length, end - offset)]


def read_upload_header(path: Path) -> EncryptedFile | None:
    """Inspect new files and leave old uploads readable while the migration runs."""
    with path.open("rb") as handle:
        raw_header = handle.read(FILE_HEADER.size)
        if not raw_header.startswith(FILE_MAGIC):
            return None
        return _read_encrypted_header(path, handle, raw_header)


def _read_encrypted_header(path: Path, handle: BinaryIO, raw_header: bytes) -> EncryptedFile:
    key = storage_key()
    if key is None:
        raise RuntimeError("Cannot decrypt an upload without its storage key")
    if len(raw_header) != FILE_HEADER.size:
        raise ValueError("Invalid encrypted file header")
    _, salt, size = FILE_HEADER.unpack(raw_header)
    cipher = _file_cipher(key, salt)
    tag = handle.read(TAG_BYTES)
    cipher.decrypt(_nonce(0), tag, raw_header + _file_context(path))
    records = (size + CHUNK_SIZE - 1) // CHUNK_SIZE
    expected_size = FILE_HEADER.size + TAG_BYTES + size + records * TAG_BYTES
    if os.fstat(handle.fileno()).st_size != expected_size:
        raise ValueError("Invalid encrypted file length")
    return EncryptedFile(path, size, cipher, tag)
