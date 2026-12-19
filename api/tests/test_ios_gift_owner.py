"""A buyer inherits the collectible, not the seller's profile preferences."""

import pytest
from httpx import AsyncClient
from test_api import login_as, login_demo, register_partner


@pytest.mark.parametrize("route", ["transfer", "listing", "offer"])
@pytest.mark.parametrize("hidden", [False, True])
async def test_gift_new_owner_preferences(client: AsyncClient, route: str, *, hidden: bool) -> None:
    await register_partner(client, "newowner")
    await login_demo(client)
    gifts = (await client.get("/api/gifts?owner=leon")).json()
    item = next(row for row in gifts if row["upgraded"] and row["can_upgrade"])
    base = f"/api/gifts/{item['id']}"
    if hidden:
        assert (await client.patch(base + "/visibility", json={"hidden": True})).is_success
    else:
        assert (await client.post(base + "/pin")).is_success
    if route == "listing":
        assert (await client.put(base + "/listing", json={"price_stars": 120})).is_success
    if route == "offer":
        await login_as(client, "newowner")
        assert (await client.post("/api/stars/top-up", json={"amount": 500})).is_success
        offer = await client.post(base + "/offers", json={"amount_stars": 120, "hours": 6})
        assert offer.status_code == 201, offer.text
        await login_demo(client)

    before = await client.patch(base + "/offers", json={"offers_disabled": True})
    assert before.is_success and before.json()["offers_disabled"]
    assert before.json()["hidden_in_profile"] == hidden
    assert before.json()["is_pinned"] != hidden
    if route == "transfer":
        moved = await client.post(base + "/transfer", json={"to_username": "newowner"})
    elif route == "listing":
        await login_as(client, "newowner")
        assert (await client.post("/api/stars/top-up", json={"amount": 500})).is_success
        moved = await client.post(base + "/buy", json={"expected_price_stars": 120})
    else:
        moved = await client.post(f"/api/gifts/offers/{offer.json()['id']}/accept")
    assert moved.is_success, moved.text

    await login_as(client, "newowner")
    after = (await client.get(base)).json()
    assert after["is_owned_by_me"] and after["owner_username"] == "newowner"
    assert after["serial_number"] == item["serial_number"] and after["upgraded"]
    assert after["showcased_as"] is None and after["community_slug"] is None
    assert not after["is_pinned"]
    assert not after["hidden_in_profile"]
    assert not after["offers_disabled"]
    assert not after["is_listed"]
    assert item["id"] in {g["id"] for g in (await client.get("/api/gifts?owner=newowner")).json()}
