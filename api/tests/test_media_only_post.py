from io import BytesIO

from httpx import AsyncClient
from PIL import Image


async def test_picture_post_needs_no_caption_but_empty_post_and_poll_need_text(
    client: AsyncClient,
) -> None:
    registered = await client.post(
        "/api/auth/register",
        json={"email": "picturepost@fixture.invalid", "password": "MediaFixture!2026"},
    )
    assert registered.status_code == 201
    image = BytesIO()
    Image.new("RGB", (40, 30), "teal").save(image, format="PNG")
    upload = await client.post(
        "/api/uploads/media", data={"kind": "post"},
        files={"file": ("fixture.png", image.getvalue(), "image/png")},
    )
    assert upload.status_code == 200
    photo = upload.json()["url"]
    published = await client.post("/api/feed", json={"content": "  ", "image_urls": [photo]})
    assert published.status_code == 201, published.text
    post = published.json()
    assert post["content"] == ""
    assert post["image_urls"] == [photo]
    reread = await client.get("/api/feed/" + post["id"])
    assert reread.status_code == 200
    assert reread.json()["content"] == ""
    for body in ({}, {"content": "  "}, {"image_urls": [" "]}, {"video_url": " "},
                 {"image_urls": [photo], "poll_options": ["One", "Two"]}):
        refused = await client.post("/api/feed", json=body)
        assert refused.status_code == 422, refused.text
    # Existing text-edit validation must not change when create allows media.
    blank_edit = await client.patch("/api/feed/" + post["id"], json={"content": " "})
    assert blank_edit.status_code == 422
