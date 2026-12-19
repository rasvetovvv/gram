from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from httpx import AsyncClient
from starlette.requests import Request
from starlette.websockets import WebSocketDisconnect

from app import config, main


def test_public_api_requires_explicit_signing_key_and_secure_cookies(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(config, "SITE_PUBLIC_URL", "https://social.example")
    monkeypatch.setattr(config, "CORS_ORIGINS", ("https://social.example",))
    monkeypatch.setattr(config, "EMAIL_OTP_BYPASS", False)
    monkeypatch.setattr(config, "JWT_SECRET", "")
    monkeypatch.setattr(config, "COOKIE_SECURE", True)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        config.validate_security_config()

    monkeypatch.setattr(config, "JWT_SECRET", "test-only-session-secret-0123456789abcdef")
    monkeypatch.setattr(config, "COOKIE_SECURE", False)
    with pytest.raises(RuntimeError, match="loopback"):
        config.validate_security_config()

    monkeypatch.setattr(config, "COOKIE_SECURE", True)
    config.validate_security_config()
    monkeypatch.setattr(config, "EMAIL_OTP_BYPASS", True)
    with pytest.raises(RuntimeError, match="EMAIL_OTP_BYPASS"):
        config.validate_security_config()


@pytest.mark.asyncio
async def test_browser_origin_policy_and_private_cache(client: AsyncClient) -> None:
    rejected = await client.post(
        "/api/auth/refresh", headers={"Origin": "https://unlisted.example"}
    )
    assert rejected.status_code == 403
    assert rejected.headers["cache-control"] == "no-store"
    assert "access-control-allow-origin" not in rejected.headers

    trusted_origin = config.CORS_ORIGINS[0]
    trusted = await client.post("/api/auth/refresh", headers={"Origin": trusted_origin})
    assert trusted.status_code == 401
    assert trusted.headers["access-control-allow-origin"] == trusted_origin
    assert trusted.headers["cache-control"] == "no-store"
    assert trusted.headers["x-content-type-options"] == "nosniff"

    no_origin = await client.post("/api/auth/refresh", headers={"Sec-Fetch-Site": "cross-site"})
    assert no_origin.status_code == 403


def test_websocket_origin_is_checked_before_authentication() -> None:
    client = TestClient(main.app)
    for origin, code in [("https://unlisted.example", 4403), (config.CORS_ORIGINS[0], 4401)]:
        with (
            pytest.raises(WebSocketDisconnect) as closed,
            client.websocket_connect("/ws/social", headers={"Origin": origin}),
        ):
            pytest.fail("An unauthenticated socket was accepted")
        assert closed.value.code == code


def test_websocket_token_is_read_from_headers_only(monkeypatch: pytest.MonkeyPatch) -> None:
    values: list[str] = []

    def reject_token(token: str) -> dict[str, str]:
        values.append(token)
        return {}

    monkeypatch.setattr(main, "decode_access_token", reject_token)
    client = TestClient(main.app)
    for path in ("/ws/social", "/ws/chats/00000000-0000-0000-0000-000000000001"):
        for headers in ({}, {"Authorization": "Bearer header-session"}):
            with pytest.raises(WebSocketDisconnect), client.websocket_connect(
                f"{path}?access_token=query-session", headers=headers
            ):
                pytest.fail("An unauthenticated socket was accepted")
    assert values == ["header-session", "header-session"]


@pytest.mark.asyncio
async def test_invalid_auth_body_does_not_echo_credentials(client: AsyncClient) -> None:
    submitted_password = "local-test-password-" * 10
    response = await client.post(
        "/api/auth/login", json={"identifier": config.DEMO_USERNAME, "password": submitted_password}
    )
    assert response.status_code == 422
    assert submitted_password not in response.text
    assert response.json()["detail"][0]["loc"] == ["body", "password"]
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.asyncio
async def test_stale_refresh_clears_cookies_on_the_actual_error_response(
    client: AsyncClient,
) -> None:
    response = await client.post("/api/auth/refresh", headers={"Cookie": "gram_refresh=expired"})
    assert response.status_code == 401
    assert response.headers["cache-control"] == "no-store"
    cookies = response.headers.get_list("set-cookie")
    assert any(cookie.startswith("gram_access=") and "Max-Age=0" in cookie for cookie in cookies)
    assert any(cookie.startswith("gram_refresh=") and "Max-Age=0" in cookie for cookie in cookies)


@pytest.mark.asyncio
async def test_login_limits_password_checks_across_account_aliases(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    checks = 0

    def reject_password(_password: str, _encoded: str) -> bool:
        nonlocal checks
        checks += 1
        return False

    monkeypatch.setattr(main, "verify_password", reject_password)
    for attempt in range(15):
        alias = config.DEMO_USERNAME if attempt % 2 == 0 else config.DEMO_EMAIL
        response = await client.post(
            "/api/auth/login", json={"identifier": alias, "password": "test-password"}
        )
        assert response.status_code == 401
    response = await client.post(
        "/api/auth/login", json={"identifier": config.DEMO_EMAIL, "password": "test-password"}
    )
    assert response.status_code == 429
    assert int(response.headers["retry-after"]) > 0
    assert checks == 15


def test_client_address_comes_from_the_asgi_server() -> None:
    request = Request(
        {
            "type": "http",
            "client": ("192.0.2.10", 12345),
            "headers": [(b"x-forwarded-for", b"198.51.100.10")],
        }
    )
    assert main._client_ip(request) == "192.0.2.10"  # noqa: SLF001
