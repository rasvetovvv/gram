"""GRAM iOS request shapes against an isolated API, including the chat-fixture.json scenario."""

from io import BytesIO
from typing import Any
from uuid import uuid4

from httpx import AsyncClient
from PIL import Image, ImageOps
from test_api import login_as, login_demo, register_partner


async def test_real_chat_and_post_models(client: AsyncClient) -> None:
    await login_demo(client)

    async def request(method: str, path: str, **kwargs: Any) -> Any:
        response = await client.request(method, "/api/" + path, **kwargs)
        assert 200 <= response.status_code < 300, (
            method,
            path,
            response.status_code,
            response.text[:100],
        )
        return response.json()

    title = "Группа для проверки iOS"
    chat = await request(
        "POST", "chats/groups", json={"title": title, "members": ["maya"], "is_public": False}
    )
    group = "chats/" + chat["id"]
    did = str(uuid4())
    text = {"content": "Встреча в пятницу", "client_message_id": did}
    first = await request("POST", group + "/messages", json=text)
    again = await request("POST", group + "/messages", json=text)
    assert again["id"] == first["id"]
    message = group + "/messages/" + first["id"]
    edited = await request("PATCH", message, json={"content": "Встреча в субботу"})
    assert edited["edited_at"]
    pin = await request("POST", message + "/pin")
    assert pin["pinned"]
    reply = await request(
        "POST",
        group + "/messages",
        json={
            "content": "До встречи",
            "client_message_id": str(uuid4()),
            "reply_to_id": first["id"],
        },
    )
    assert reply["reply_to"]["content"] == edited["content"]
    poll = await request(
        "POST",
        group + "/polls",
        json={"question": "Где?", "kind": "poll", "multiple": True, "options": ["А", "Б"]},
    )
    vote = await request(
        "POST", group + "/messages/" + poll["id"] + "/vote", json={"options": [0, 1]}
    )
    assert all(o["mine"] for o in vote["options"])
    # Same MPEG-4 container signature as AVAudioRecorder. Server stores bytes, does not play them.
    fields = {"duration_ms": "4100", "peaks": "1,2,4,3", "client_message_id": str(uuid4())}
    clip = b"\x00\x00\x00\x20ftypM4A " + b"\0" * 120
    voice = await request(
        "POST", group + "/voice", files={"file": ("voice.m4a", clip, "audio/mp4")}, data=fields
    )
    assert voice["voice_duration_ms"] == 4100
    assert voice["voice_peaks"] == [1, 2, 4, 3]
    assert (
        await request(
            "POST", group + "/voice", files={"file": ("voice.m4a", clip, "audio/mp4")}, data=fields
        )
    )["id"] == voice["id"]
    messages = await request("GET", group + "/messages")
    older = await request("GET", group + "/messages?before=" + voice["id"] + "&mark_read=false")
    assert [i["id"] for i in older] == [i["id"] for i in messages[:-1]]
    info = await request("GET", group + "/info")
    assert info["messages_count"] == len(messages)
    assert len(info["members"]) == 2
    assert any(row["edited_at"] and row["pinned"] for row in messages)
    assert any(row["voice_peaks"] == [1, 2, 4, 3] for row in messages)
    assert any(row["poll"] and all(i["mine"] for i in row["poll"]["options"]) for row in messages)
    folder = await request("POST", "chats/folders", json={"title": "Работа"})
    entry = "chats/folders/" + folder["id"] + "/chats/" + chat["id"]
    assigned = await request("PUT", entry, json={})
    assert assigned["chat_ids"] == [chat["id"]]
    await request("DELETE", entry)
    await request("DELETE", "chats/folders/" + folder["id"])
    poll_post = await request(
        "POST",
        "feed",
        json={
            "content": "Когда?",
            "client_post_id": str(uuid4()),
            "poll_options": ["Сегодня", "Завтра"],
            "poll_duration_days": 3,
        },
    )
    assert poll_post["can_edit"]
    assert poll_post["can_delete"]
    assert len(poll_post["poll"]["options"]) == 2


async def test_notification_pages_author_and_read_state(client: AsyncClient) -> None:
    await register_partner(client, "iosnotice")
    await login_as(client, "iosnotice")
    assert (await client.post("/api/users/leon/follow")).is_success
    other = next(
        row for row in (await client.get("/api/feed")).json() if row["author"]["username"] == "leon"
    )
    assert (await client.post(f"/api/feed/{other['id']}/like")).is_success
    await login_demo(client)

    async def unread() -> int:
        return (await client.get("/api/notifications/unread-count")).json()["unread_count"]

    original = await unread()
    assert original >= 2
    first = (await client.get("/api/notifications/page?limit=1")).json()
    assert len(first["items"]) == 1
    assert first["next_cursor"]
    next_page = (
        await client.get(
            "/api/notifications/page", params={"cursor": first["next_cursor"], "limit": 50}
        )
    ).json()
    assert next_page["items"]
    assert first["items"][0]["id"] not in {i["id"] for i in next_page["items"]}
    assert (await client.post("/api/notifications/" + first["items"][0]["id"] + "/read")).is_success
    assert (await unread()) == original - 1
    url = "/api/users/iosnotice/notification-mute"
    assert not (await client.get(url)).json()["muted"]
    assert (await client.put(url, json={})).json()["muted"]
    assert not any(
        n.get("actor") and n["actor"]["username"] == "iosnotice"
        for n in (await client.get("/api/notifications/page")).json()["items"]
    )
    assert not (await client.delete(url)).json()["muted"]
    assert (await unread()) == original - 1
    assert (await client.post("/api/notifications/read-all")).is_success
    assert (await unread()) == 0


async def test_ios_discussion_owner_and_reader(client: AsyncClient) -> None:
    await login_demo(client)
    post = (await client.post("/api/feed", json={"content": "iOS discussion"})).json()
    path = f"/api/feed/{post['id']}"
    url = path + "/comments/native"
    await register_partner(client, "iosreader")
    await login_as(client, "iosreader")
    created = await client.post(url, json={"content": "Question"})
    assert created.status_code == 201
    root = created.json()
    assert root["can_edit"]
    assert root["can_delete"]
    assert root["post_author_id"] == post["author"]["id"]
    comment = "/api/comments/" + root["id"]
    updated = (await client.patch(comment, json={"content": "Edited question"})).json()
    assert updated["edited_at"]
    assert updated["content"] == "Edited question"
    await login_demo(client)
    page = (await client.get(path + "/comments/page?sort=top&limit=30")).json()
    assert len(page["comments"]) == 1
    foreign = page["comments"][0]
    assert foreign["can_delete"]
    assert not foreign["can_edit"]
    assert (await client.patch(comment, json={"content": "Other text"})).status_code == 403
    assert (await client.post(comment + "/like")).json()["liked_by_me"]
    assert not (await client.post(comment + "/like")).json()["liked_by_me"]
    for text in ("One", "Two"):
        response = await client.post(url, json={"parent_id": root["id"], "content": text})
        assert response.status_code == 201
        assert response.json()["reply_to_display_name"] == root["author"]["display_name"]
    first = (await client.get(comment + "/replies?limit=1")).json()
    assert first["has_more"]
    assert first["comments"][0]["content"] == "One"
    second = (
        await client.get(comment + "/replies", params={"limit": 20, "cursor": first["next_cursor"]})
    ).json()
    assert [row["content"] for row in second["comments"]] == ["Two"]
    assert not second["has_more"]
    assert (await client.get(comment)).json()["replies_count"] == 2
    assert (await client.get(path)).json()["comments_count"] == 3
    assert (await client.delete(comment)).is_success
    assert (await client.get(path)).json()["comments_count"] == 0
    assert (await client.get(comment)).status_code == 404


async def test_ios_privacy_patches_and_exceptions_do_not_reset_alerts(client: AsyncClient) -> None:
    await register_partner(client, "iosfriend")
    await login_demo(client)
    peer = (await client.get("/api/users/iosfriend")).json()["id"]
    root = "/api/users/me"
    settings = root + "/settings"
    privacy = root + "/privacy"
    rule = await client.put(
        privacy + "/MESSAGES",
        json={"audience": "nobody", "allow_ids": [peer], "deny_ids": []},
    )
    assert rule.is_success
    assert [i["id"] for i in rule.json()["allow"]] == [peer]
    patches = {
        "notify_comments": False,
        "show_online": False,
        "show_balance": False,
        "comment_access": "followers",
        "wall_access": "nobody",
        "who_can_add_to_groups": "following",
        "notify_follows": False,
        "who_can_message": "following",
        "accept_gifts": False,
    }
    for key, value in patches.items():
        result = await client.patch(settings, json={key: value})
        assert result.is_success
        assert result.json()[key] == value
    kept = (await client.get(settings)).json()
    assert {key: kept[key] for key in patches} == patches
    rules = {i["rule"]: i for i in (await client.get(privacy)).json()["rules"]}
    assert rules["LAST_SEEN"]["audience"] == "nobody"
    assert rules["MESSAGES"]["audience"] == "following"
    assert [i["id"] for i in rules["MESSAGES"]["allow"]] == [peer]
    invalid = await client.put(
        privacy + "/MESSAGES",
        json={"audience": "everyone", "allow_ids": [peer], "deny_ids": [peer]},
    )
    assert invalid.status_code == 422
    assert (await client.get(settings)).json()["who_can_message"] == "following"
    await login_as(client, "iosfriend")
    response = await client.post("/api/chats/direct/leon")
    assert response.is_success


async def test_ios_photo_message_as_received(client: AsyncClient) -> None:
    """Check media as seen by the recipient, including a rotated iPhone JPEG."""
    await register_partner(client, "iosphotopeer")
    await login_demo(client)
    chat = await client.post("/api/chats/direct/iosphotopeer")
    messages = f"/api/chats/{chat.json()['id']}/messages"
    original = await client.post(messages, json={"content": "Фото?"})
    assert original.status_code == 201
    received = []
    for orientation, size in [(1, (900, 450)), (6, (450, 900))]:
        jpeg = BytesIO()
        metadata = Image.Exif()
        metadata[274] = orientation
        Image.new("RGB", (900, 450), "indigo").save(jpeg, format="JPEG", exif=metadata)
        payload = jpeg.getvalue()
        fields = {
            "client_message_id": str(uuid4()),
            "reply_to_id": original.json()["id"],
            "caption": "Панорама набережной. Смотри, как много места по краям.",
        }
        files = {"file": ("photo.jpg", payload, "image/jpeg")}
        sent = await client.post(messages + "/media", files=files, data=fields)
        assert sent.status_code == 201, sent.text
        row = sent.json()
        assert row["media_kind"] == "image"
        assert row["reply_to"]["id"] == fields["reply_to_id"]
        assert row["content"] == fields["caption"]
        again = await client.post(messages + "/media", files=files, data=fields)
        assert again.json()["id"] == row["id"]
        received.append((row["id"], row["media_url"], payload, size))

    await login_as(client, "iosphotopeer")
    history = (await client.get(messages)).json()
    assert [row["id"] for row in history if row["media_url"]] == [item[0] for item in received]
    for _, url, payload, expected in received:
        result = await client.get(url)
        assert result.status_code == 200
        assert result.content == payload
        with Image.open(BytesIO(result.content)) as source:
            assert ImageOps.exif_transpose(source).size == expected


async def test_ios_collectible_permalink_accepts_old_slug_and_current_uuid(
    client: AsyncClient,
) -> None:
    await login_demo(client)
    gifts = (await client.get("/api/gifts", params={"owner": "leon"})).json()
    item = gifts[0]
    for key in (item["id"], item["slug"]):
        response = await client.get("/api/gifts/" + key)
        assert response.status_code == 200
        assert response.json()["id"] == item["id"]
        assert response.json()["serial_number"] == item["serial_number"]
    assert (await client.get("/api/gifts/nonexistent-gift-12456")).status_code == 404


async def test_ios_channel_summary_follows_role_changes(client: AsyncClient) -> None:
    await register_partner(client, "iphoneeditor")
    await login_demo(client)
    chat = (await client.post("/api/chats/channels", json={"title": "Notes"})).json()
    path = "/api/chats/" + chat["id"]
    assert (await client.get(path + "/summary")).json()["can_publish"] is True
    await login_as(client, "iphoneeditor")
    assert (await client.get(path + "/summary")).status_code == 403
    await client.post("/api/chats/join/" + chat["invite_code"])
    summary = (await client.get(path + "/summary")).json()
    assert summary["can_publish"] is False
    assert summary["invite_code"] is None
    for grant in [True, False]:
        await login_demo(client)
        result = await client.patch(path + "/channel/admins/iphoneeditor", json={"is_admin": grant})
        assert result.status_code == 200
        await login_as(client, "iphoneeditor")
        assert (await client.get(path + "/summary")).json()["can_publish"] is grant
