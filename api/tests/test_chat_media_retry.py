import uuid
from io import BytesIO

from httpx import AsyncClient
from PIL import Image

from app import main


async def test_media_retry_stores_one_attachment_and_does_not_restore_deleted_message(
    client: AsyncClient,
) -> None:
    response = await client.post(
        "/api/auth/register",
        json={"email": "mediaretry@fixture.invalid", "password": "MediaFixture!2026"},
    )
    assert response.status_code == 201
    chat_id = (await client.post("/api/chats/saved")).json()["id"]
    path = f"/api/chats/{chat_id}/messages/media"
    image = BytesIO()
    Image.new("RGB", (40, 30), "teal").save(image, format="PNG")
    message_id = str(uuid.uuid4())
    data = {"caption": "Retry photo", "client_message_id": message_id}
    files = {"file": ("fixture.png", image.getvalue(), "image/png")}
    first = await client.post(path, data=data, files=files)
    assert first.status_code == 201, first.text
    retry = await client.post(path, data=data, files=files)
    assert retry.status_code == 201, retry.text
    assert first.json()["id"] == retry.json()["id"] == message_id
    assert first.json()["media_url"] == retry.json()["media_url"]
    assert len(list((main.MEDIA_ROOT / "chats").iterdir())) == 1

    history = (await client.get(f"/api/chats/{chat_id}/messages")).json()
    assert [message["id"] for message in history] == [message_id]
    second_chat = (await client.post("/api/chats/direct/maya")).json()["id"]
    collision = await client.post(
        f"/api/chats/{second_chat}/messages/media", data=data, files=files
    )
    assert collision.status_code == 409
    assert len(list((main.MEDIA_ROOT / "chats").iterdir())) == 1
    removed = await client.delete(f"/api/chats/{chat_id}/messages/{message_id}?scope=all")
    assert removed.status_code == 200
    gone = await client.post(path, data=data, files=files)
    assert gone.status_code == 410
    assert len(list((main.MEDIA_ROOT / "chats").iterdir())) == 1

    recovery_id = str(uuid.uuid4())
    rejected = await client.post(
        path,
        data={"client_message_id": recovery_id},
        files={"file": ("bad.png", b"not an image", "image/png")},
    )
    assert rejected.status_code == 422
    recovered = await client.post(path, data={"client_message_id": recovery_id}, files=files)
    assert recovered.status_code == 201
    assert recovered.json()["id"] == recovery_id
    assert len(list((main.MEDIA_ROOT / "chats").iterdir())) == 2
