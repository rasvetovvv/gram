from datetime import UTC, datetime, timedelta
from io import BytesIO

import pytest
from httpx import AsyncClient
from PIL import Image


async def account(client: AsyncClient, username: str) -> None:
    response = await client.post(
        "/api/auth/register",
        json={
            "email": f"{username}@stories.invalid",
            "password": "StoryFixture!2026",
        },
    )
    assert response.status_code == 201
    response = await client.patch(
        "/api/users/me", json={"username": username, "display_name": username}
    )
    assert response.status_code == 200


async def test_composed_text_story_preserves_layers_and_follower_audience(
    client: AsyncClient,
) -> None:
    await account(client, "storyauthor")
    editor = {
        "type": "TEXT",
        "text": "История с телефона",
        "visibility": "FOLLOWERS",
        "backgroundColor": "#284158",
        "layers": [
            {
                "id": "caption",
                "type": "text",
                "text": "Второй слой",
                "x": 0.3,
                "y": 0.7,
                "rotation": -12,
                "color": "#ffffff",
                "align": "left",
                "zIndex": 1,
            },
            {
                "id": "emoji",
                "type": "sticker",
                "stickerType": "emoji",
                "value": "🎁",
                "x": 0.8,
                "y": 0.2,
                "scale": 1.4,
                "zIndex": 2,
            },
        ],
    }
    response = await client.post(
        "/api/users/me/stories",
        json={
            "editor": editor,
            "highlight": False,
            "expires_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
        },
    )
    assert response.status_code == 201, response.text
    story_id = response.json()["id"]
    saved = response.json()["editor"]
    assert saved["layers"][0]["text"] == "Второй слой"
    assert saved["layers"][1]["value"] == "🎁"
    assert saved["visibility"] == "FOLLOWERS"
    await client.post("/api/auth/logout")
    await account(client, "storyreader")
    assert (await client.get("/api/users/storyauthor/stories")).json() == []
    assert (await client.post(f"/api/stories/{story_id}/view")).status_code == 403
    response = await client.post("/api/users/storyauthor/follow")
    assert response.status_code == 200
    stories = (await client.get("/api/users/storyauthor/stories")).json()
    assert stories[0]["editor"] == saved
    assert (await client.post(f"/api/stories/{story_id}/view")).status_code == 200


async def test_native_upload_can_be_used_by_story_without_exposing_drafts(
    client: AsyncClient,
) -> None:
    await account(client, "mediaauthor")
    image = BytesIO()
    Image.new("RGB", (12, 12), "#284158").save(image, format="PNG")
    uploaded = await client.post(
        "/api/uploads/media",
        data={"kind": "image"},
        files={"file": ("phone.png", image.getvalue(), "image/png")},
    )
    assert uploaded.status_code == 200, uploaded.text
    url = uploaded.json()["url"]
    await client.post("/api/auth/logout")
    await account(client, "mediareader")
    assert (await client.get(url)).status_code == 404
    await client.post("/api/auth/logout")
    await client.post(
        "/api/auth/login", json={"identifier": "mediaauthor", "password": "StoryFixture!2026"}
    )
    made = await client.post(
        "/api/users/me/stories",
        json={
            "media_url": url,
            "editor": {"type": "IMAGE", "visibility": "FOLLOWERS"},
            "highlight": True,
        },
    )
    assert made.status_code == 201
    await client.post("/api/auth/logout")
    await client.post(
        "/api/auth/login", json={"identifier": "mediareader", "password": "StoryFixture!2026"}
    )
    assert (await client.get(url)).status_code == 404
    await client.post("/api/users/mediaauthor/follow")
    visible = await client.get(url)
    assert visible.status_code == 200
    assert visible.content == image.getvalue()
    assert "no-store" in visible.headers["cache-control"]
    assert (
        await client.post(
            "/api/uploads/media",
            data={"kind": "image"},
            files={"file": ("bad.png", b"not an image", "image/png")},
        )
    ).status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"editor": {"type": "TEXT", "text": ""}},
        {"editor": {"type": "TEXT", "text": "Hi", "backgroundColor": "url(https://invalid/)"}},
        {
            "editor": {
                "type": "TEXT",
                "text": "Hi",
                "layers": [{"id": "x", "type": "sticker", "value": "x", "x": 9999}],
            }
        },
        {"editor": {"type": "VIDEO"}},
    ],
)
async def test_story_editor_rejects_empty_or_invalid_compositions(
    client: AsyncClient, payload: dict
) -> None:
    await account(client, "invalidstory")
    assert (await client.post("/api/users/me/stories", json=payload)).status_code == 422
