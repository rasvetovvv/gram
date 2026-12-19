"""Encrypt legacy rows and uploads in place. Safe to rerun after an interruption."""

from __future__ import annotations

import asyncio

from sqlalchemy import text

from app.config import MEDIA_ROOT
from app.db import engine
from app.storage_crypto import TEXT_PREFIX, read_upload_header, seal_text, storage_key, write_upload

TEXT_FIELDS = (
    ("messages", "content", "chat-message", False),
    ("notifications", "text", "notification", False),
    ("post_drafts", "content", "post-draft", False),
    ("posts", "content", "post", True),
    ("post_comments", "content", "post-comment", True),
)
UPLOAD_FOLDERS = (
    "avatars",
    "covers",
    "community-avatars",
    "community-covers",
    "posts",
    "stories",
    "chats",
    "voice",
    "round",
    "files",
    "chat-files",
)
BATCH_SIZE = 200


async def migrate_field(table: str, field: str, scope: str, key: bytes, *, length: bool) -> int:
    changed = 0
    while True:
        async with engine.begin() as connection:
            lock = " FOR UPDATE" if connection.dialect.name == "postgresql" else ""
            rows = (
                await connection.execute(
                    text(
                        f"SELECT id, {field} FROM {table} WHERE {field} NOT LIKE :prefix "  # noqa: S608
                        f"ORDER BY id LIMIT {BATCH_SIZE}{lock}"
                    ),
                    {"prefix": TEXT_PREFIX + "%"},
                )
            ).all()
            if not rows:
                return changed
            extra = ", content_length = :length" if length else ""
            update = text(f"UPDATE {table} SET {field} = :sealed{extra} WHERE id = :id")  # noqa: S608
            await connection.execute(
                update,
                [
                    {
                        "sealed": seal_text(value, scope, key),
                        "id": row_id,
                        "length": len(value.strip()),
                    }
                    for row_id, value in rows
                ],
            )
            changed += len(rows)


async def main() -> None:
    key = storage_key()
    if key is None:
        raise RuntimeError("Configure the storage key before migrating")
    for table, field, scope, length in TEXT_FIELDS:
        count = await migrate_field(table, field, scope, key, length=length)
        print(f"{table}.{field}: {count} encrypted")  # noqa: T201
    for folder in UPLOAD_FOLDERS:
        directory = MEDIA_ROOT / folder
        if not directory.is_dir() or directory.is_symlink():
            continue
        changed = 0
        for path in directory.iterdir():
            if not path.is_file() or path.is_symlink() or path.name.startswith("."):
                continue
            if read_upload_header(path) is None:
                write_upload(path, path.read_bytes())
                changed += 1
        print(f"{folder}: {changed} files encrypted")  # noqa: T201
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
