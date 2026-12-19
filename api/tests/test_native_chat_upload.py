import uuid
from io import BytesIO

from httpx import AsyncClient
from PIL import Image

from app import main


async def test_native_chat_image_upload_validates_bytes_and_rejects_other_kinds(
    client: AsyncClient,
) -> None:
    image = BytesIO()
    Image.new("RGB", (40, 30), "teal").save(image, format="PNG")
    files = {"file": ("fixture.png", image.getvalue(), "image/png")}
    path = "/api/uploads/media"
    assert (await client.post(path, data={"kind": "chat-image"}, files=files)).status_code == 401
    registered = await client.post(
        "/api/auth/register",
        json={"email": "nativeupload@fixture.invalid", "password": "MediaFixture!2026"},
    )
    assert registered.status_code == 201
    image_kinds = ("image", "chat-image", "post", "story", "avatar", "cover")
    for kind in image_kinds:
        uploaded = await client.post(path, data={"kind": kind}, files=files)
        assert uploaded.status_code == 200, uploaded.text
        name = uploaded.json()["url"].removeprefix("/media/posts/")
        assert (main.MEDIA_ROOT / "posts" / name).read_bytes() == image.getvalue()

    invalid = await client.post(
        path, data={"kind": "chat-image"},
        files={"file": ("invalid.png", b"not an image", "image/png")},
    )
    assert invalid.status_code == 422
    for kind in ("chat-file", "chat-voice", "secret-image", "unknown"):
        rejected = await client.post(path, data={"kind": kind}, files=files)
        assert rejected.status_code == 415, rejected.text
    for kind in ("chat-video", "post-video", "story-video", "cover-video"):
        rejected = await client.post(path, data={"kind": kind}, files=files)
        assert rejected.status_code == 415  # A PNG cannot be relabelled as a video.
    assert len(list((main.MEDIA_ROOT / "posts").iterdir())) == len(image_kinds)


async def test_native_voice_retry_and_document_draft_preserve_shared_storage(
    client: AsyncClient,
) -> None:
    registered = await client.post(
        "/api/auth/register",
        json={"email": "attachments@fixture.invalid", "password": "MediaFixture!2026"},
    )
    assert registered.status_code == 201
    draft = await client.post(
        "/api/uploads/media", data={"kind": "chat-file"},
        files={"file": ("report.txt", b"Native document fixture", "text/plain")},
    )
    assert draft.status_code == 200
    response = await client.get(draft.json()["url"])
    assert response.status_code == 200
    assert response.content == b"Native document fixture"
    assert response.headers["content-disposition"].startswith("attachment")
    chat_id = (await client.post("/api/chats/saved")).json()["id"]
    message_id = str(uuid.uuid4())
    recording = bytes.fromhex("1a45dfa3") + bytes(2048)
    data = {"duration_ms": "2400", "peaks": ",".join(["16"] * 100),
            "client_message_id": message_id}
    files = {"file": ("voice.webm", recording, "audio/webm")}
    upload = await client.post("/api/uploads/media", data={"kind": "chat-voice"}, files=files)
    assert upload.status_code == 200
    first = await client.post(f"/api/chats/{chat_id}/voice", data=data, files=files)
    retry = await client.post(f"/api/chats/{chat_id}/voice", data=data, files=files)
    assert first.status_code == 201, first.text
    assert retry.status_code == 201, retry.text
    assert first.json()["id"] == retry.json()["id"] == message_id
    assert len(first.json()["voice_peaks"]) == 100
    assert len(list((main.MEDIA_ROOT / "voice").iterdir())) == 1
    deleted = await client.delete(f"/api/chats/{chat_id}/messages/{message_id}?scope=all")
    assert deleted.status_code == 200
    assert (await client.get(first.json()["media_url"])).status_code == 404
    replay = await client.post(f"/api/chats/{chat_id}/voice", data=data, files=files)
    assert replay.status_code == 410
