"""Visible chat history and the shared-media list must agree across devices."""

from datetime import UTC, datetime, timedelta
from io import BytesIO
from uuid import UUID

from httpx import AsyncClient
from PIL import Image
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession
from test_api import login_as, login_demo, register_partner

from app.models import Message


async def test_history_same_timestamp_across_pages(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await register_partner(client, "sameclock")
    await login_demo(client)
    chat_id = (await client.post("/api/chats/direct/sameclock")).json()["id"]
    path = f"/api/chats/{chat_id}/messages"
    ids = []
    for index in range(8):
        item = await client.post(path, json={"content": f"Кадр {index}"})
        assert item.status_code == 201
        ids.append(item.json()["id"])
    await db_session.execute(
        update(Message)
        .where(Message.chat_id == UUID(chat_id))
        .values(created_at=datetime.now(UTC) - timedelta(minutes=5))
    )
    await db_session.commit()
    assert (await client.delete(f"{path}/{ids[1]}?scope=me")).status_code == 200
    seen: list[str] = []
    cursor = ""
    for _ in range(5):
        page = await client.get(f"{path}?limit=2&mark_read=false{cursor}")
        assert page.status_code == 200
        older = [m["id"] for m in page.json()]
        if not older:
            break
        assert not set(older).intersection(seen)
        seen = older + seen
        cursor = "&before=" + older[0]
    assert seen == sorted(set(ids) - {ids[1]})
    assert seen == [m["id"] for m in (await client.get(path)).json()]
    await login_as(client, "sameclock")
    assert [m["id"] for m in (await client.get(path)).json()] == sorted(ids)


async def test_shared_media_tracks_personal_history(client: AsyncClient) -> None:
    await register_partner(client, "shelfpeer")
    await login_demo(client)
    chat_id = (await client.post("/api/chats/direct/shelfpeer")).json()["id"]
    path = f"/api/chats/{chat_id}"
    image = BytesIO()
    Image.new("RGB", (72, 36), "blue").save(image, format="JPEG")
    for filename, body, mime in [
        ("picture.jpg", image.getvalue(), "image/jpeg"),
        ("report.txt", b"report", "text/plain"),
    ]:
        response = await client.post(
            path + "/messages/media",
            files={"file": (filename, body, mime)},
            data={"caption": f"https://imlarp.xyz/{filename}"},
        )
        assert response.status_code == 201
    info = (await client.get(path + "/info")).json()
    assert len(info["links"]) == info["messages_count"] == 2
    assert len(info["media"]) == len(info["files"]) == 1
    for item in info["media"] + info["files"]:
        response = await client.delete(path + "/messages/" + item["message_id"] + "?scope=me")
        assert response.status_code == 200
    assert (await client.get(path + "/messages")).json() == []
    personal = (await client.get(path + "/info")).json()
    assert personal["media"] == personal["files"] == personal["links"] == []
    assert personal["messages_count"] == 0
    await login_as(client, "shelfpeer")
    other = (await client.get(path + "/info")).json()
    for field in ("media", "files", "links", "messages_count"):
        assert other[field] == info[field]


async def test_shared_links_respect_expiration_and_pins(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await register_partner(client, "shelfclock")
    await login_demo(client)
    chat_id = (await client.post("/api/chats/direct/shelfclock")).json()["id"]
    path = f"/api/chats/{chat_id}"
    for name in ("expired", "kept"):
        response = await client.post(
            path + "/messages", json={"content": f"https://imlarp.xyz/{name}"}
        )
        assert response.status_code == 201
    pinned = response.json()["id"]
    assert (await client.post(f"{path}/messages/{pinned}/pin")).status_code == 200
    assert (await client.patch(path + "/autodelete", json={"seconds": 86400})).status_code == 200
    await db_session.execute(
        update(Message)
        .where(Message.chat_id == UUID(chat_id))
        .values(created_at=datetime.now(UTC) - timedelta(days=3))
    )
    await db_session.commit()
    info = (await client.get(path + "/info")).json()
    assert [link["message_id"] for link in info["links"]] == [pinned]
    assert info["messages_count"] == len((await client.get(path + "/messages")).json())
