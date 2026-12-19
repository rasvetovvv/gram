"""Friend lists, followers and the profile card share the same displayed identity."""

from httpx import AsyncClient
from test_api import login_as, login_demo, register_partner


async def test_profile_friend_rows_respect_appearance_and_hidden_presence(client: AsyncClient) -> None:
    await register_partner(client, "friendone")
    await register_partner(client, "friendtwo")
    await login_demo(client)
    for name in ("friendone", "friendtwo"):
        assert (await client.post(f"/api/users/{name}/follow")).is_success
    assert (await client.post("/api/stars/top-up", json={"amount": 1000})).is_success
    assert (await client.post("/api/premium/purchase", json={"plan": "monthly"})).is_success
    first = (await client.get("/api/gifts?owner=leon")).json()[0]
    assert (await client.put(f"/api/gifts/{first['id']}/showcase", json={"slot": "name"})).is_success
    assert (await client.patch("/api/users/me/settings", json={"show_online": False})).is_success
    for name in ("friendone", "friendtwo"):
        await login_as(client, name)
        assert (await client.post("/api/users/leon/follow")).is_success
    await login_as(client, "friendone")
    for route in ["friends", "followers", "following"]:
        data = (await client.get(f"/api/users/friendone/{route}")).json()
        rows = data["items"] if route == "friends" else data
        shown = next(user for user in rows if user["username"] == "leon")
        assert shown["is_online"] is False, route
        assert shown["is_premium"] is True, route
        assert shown["name_gift"]["id"] == first["id"], route
    await login_demo(client)
    assert (await client.patch(f"/api/gifts/{first['id']}/visibility", json={"hidden": True})).is_success
    rows = (await client.get("/api/users/friendone/friends")).json()["items"]
    assert next(user for user in rows if user["username"] == "leon")["name_gift"] is None
    data = (await client.get("/api/users/leon/friends?limit=200")).json()
    assert data["total"] >= 2
    for i in [0, 1]:
        page = (await client.get(f"/api/users/leon/friends?limit=1&offset={i}")).json()
        assert page["total"] == data["total"] and page["items"] == data["items"][i : i + 1]
    matches = (await client.get("/api/users/leon/friends?q=%40friendtwo")).json()
    assert [row["username"] for row in matches["items"]] == ["friendtwo"]


async def test_profile_best_friends_require_current_mutual_follow(client: AsyncClient) -> None:
    await register_partner(client, "friendone")
    await login_as(client, "friendone")
    assert (await client.post("/api/users/leon/follow")).is_success
    assert (await client.put("/api/users/me/best-friends/leon")).status_code == 409
    await login_demo(client)
    assert (await client.post("/api/users/friendone/follow")).is_success
    assert (await client.put("/api/users/me/best-friends/friendone")).is_success
    await login_as(client, "friendone")
    assert (await client.put("/api/users/me/best-friends/leon")).is_success
    private = (await client.get("/api/users/leon/friends/extra")).json()
    assert private["we_are_best"] and private["best"] == []
    assert (await client.delete("/api/users/leon/follow")).is_success
    for username, other in [("friendone", "leon"), ("leon", "friendone")]:
        if username == "leon":
            await login_demo(client)
        best = (await client.get("/api/users/me/best-friends")).json()
        assert other not in best["usernames"]
        assert not (await client.get(f"/api/users/{other}/friends/extra")).json()["we_are_best"]
