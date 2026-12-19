"""Profile operations used by iPhone and the web. All writes stay in the test database."""

from httpx import AsyncClient
from test_api import login_as, login_demo, register_partner


async def test_ios_identity_theme_and_badges(client: AsyncClient) -> None:
    await register_partner(client, "iosviewer")
    await login_demo(client)
    colors = {"theme_from": "#FE0A02", "theme_to": "#DF0266"}
    assert (await client.patch("/api/users/me", json=colors)).status_code == 402
    await client.post("/api/stars/top-up", json={"amount": 1000})
    assert (await client.post("/api/premium/purchase", json={"plan": "monthly"})).is_success
    changes = {
        **colors,
        "profile_decoration": "cat_ears",
        "profile_layout": "centered",
        "profile_icons": "tinted",
        "profile_effect": "ripple",
        "name_marks": ["code", "rocket", "leaf", "heart", "gem", "ghost", "cat"],
        "avatar_ring": "viewfinder",
        "profile_tint": "card",
        "card_pattern": "plate",
        "profile_song_title": "Sunset",
        "profile_song_artist": "Test",
        "profile_song_url": "https://example.org/song.mp3",
        "organization": "Studio",
        "extra_tags": ["#Gram", "автор", "gram"],
    }
    saved = await client.patch("/api/users/me", json=changes)
    assert saved.is_success, saved.text
    note = await client.put("/api/users/me/note", json={"content": "  Делаю GRAM  "})
    assert note.json()["content"] == "Делаю GRAM"
    shelf = (await client.get("/api/users/me/badges")).json()
    assert shelf["limit"] == 7
    catalog = (await client.get("/api/badges")).json()
    assert {row["badge"]["id"] for row in shelf["badges"]} == {b["id"] for b in catalog}
    earned = [row["badge"]["slug"] for row in shelf["badges"] if row["earned"]]
    selected = list(reversed(earned[:7]))
    assert len(selected) == 7
    assert (await client.put("/api/users/me/badges", json={"slugs": selected})).is_success
    await login_as(client, "iosviewer")
    other = (await client.get("/api/users/leon")).json()
    assert other["profile_views"] is None
    assert other["rating_points"] == saved.json()["rating_points"]
    assert other["note"] == "Делаю GRAM"
    assert [b["slug"] for b in other["badges"]] == selected
    assert other["extra_tags"] == ["gram", "автор"]
    for field in changes.keys() - {"extra_tags"}:
        expected = changes[field].lower() if field in colors else changes[field]
        assert other[field] == expected, field
    peer = (await client.post("/api/chats/direct/leon")).json()["peer"]
    assert peer["theme_from"] == "#fe0a02"
    assert peer["theme_to"] == "#df0266"
    assert peer["name_marks"] == changes["name_marks"]
    await login_demo(client)
    await client.put("/api/users/me/note", json={"content": ""})
    cleared = await client.patch("/api/users/me", json=dict.fromkeys(colors))
    assert cleared.is_success, cleared.text
    assert cleared.json()["theme_from"] is None
    assert cleared.json()["theme_to"] is None
    assert cleared.json()["note"] is None
    assert cleared.json()["name_marks"] == changes["name_marks"]


async def test_ios_identity_sticker_visibility(client: AsyncClient) -> None:
    await register_partner(client, "iosviewer")
    await login_demo(client)
    gifts = (await client.get("/api/gifts?owner=leon")).json()
    gift_id = gifts[0]["id"]
    slot = f"/api/gifts/{gift_id}/showcase"
    visibility = f"/api/gifts/{gift_id}/visibility"
    assert (await client.put(slot, json={"slot": "featured"})).is_success
    position = {"gift_id": gift_id, "x": 0.18, "y": 0.21, "scale": 1.15, "rotation": -20}
    for surface in ("profile", "balance"):
        placed = await client.put(
            f"/api/users/me/stickers/{surface}", json={"stickers": [position]}
        )
        assert placed.is_success, placed.text
    hidden = await client.patch(visibility, json={"hidden": True})
    assert hidden.is_success, hidden.text
    assert not hidden.json()["is_pinned"]
    assert (await client.put(slot, json={"slot": "featured"})).status_code == 409
    await login_as(client, "iosviewer")
    other = (await client.get("/api/users/leon")).json()
    assert other["featured_gift"] is None
    assert other["stickers"] == []
    assert other["balance_stickers"] == []
    assert gift_id not in {g["id"] for g in (await client.get("/api/gifts?owner=leon")).json()}
    await login_demo(client)
    assert (await client.patch(visibility, json={"hidden": False})).is_success
    profile = (await client.get("/api/users/me")).json()
    for field in ("stickers", "balance_stickers"):
        item = profile[field][0]
        assert item["gift"]["id"] == gift_id
        for key in ("x", "y", "scale", "rotation"):
            assert item[key] == position[key]
    assert profile["featured_gift"] is None
