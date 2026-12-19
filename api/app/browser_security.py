"""Browser request and response protections shared by HTTP and WebSocket routes."""

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class BrowserSecurityMiddleware:
    def __init__(self, app: ASGIApp, *, allowed_origins: tuple[str, ...]) -> None:
        self.app = app
        self.allowed_origins = frozenset(allowed_origins)

    def _origin_allowed(self, headers: Headers) -> bool:
        origins = headers.getlist("origin")
        if origins:
            return len(origins) == 1 and origins[0] in self.allowed_origins
        # CLI clients and server callbacks do not send browser Fetch Metadata.
        return headers.get("sec-fetch-site") != "cross-site"

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in {"http", "websocket"}:
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        if scope["type"] == "websocket":
            if self._origin_allowed(headers):
                await self.app(scope, receive, send)
            else:
                await send({"type": "websocket.close", "code": 4403})
            return

        if scope["method"] not in {"GET", "HEAD", "OPTIONS"} and not self._origin_allowed(headers):
            denied = JSONResponse(
                {"detail": "Источник запроса не разрешён"},
                status_code=403,
                headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
            )
            await denied(scope, receive, send)
            return

        path = scope["path"]
        protected_media = path.startswith((
            "/media/chats/", "/media/voice/", "/media/round/", "/media/posts/", "/media/stories/",
            "/api/feed/files/", "/api/chats/files/",
        ))
        private_api = (
            path == "/api/chats"
            or path.startswith(("/api/auth/", "/api/chats/", "/api/e2ee/", "/api/internal/wire/"))
            or (path.startswith("/api/") and ("cookie" in headers or "authorization" in headers))
        )

        async def protect_response(message: Message) -> None:
            if message["type"] == "http.response.start":
                response_headers = MutableHeaders(scope=message)
                response_headers.setdefault("X-Content-Type-Options", "nosniff")
                if private_api or "set-cookie" in response_headers:
                    response_headers["Cache-Control"] = "no-store"
                    response_headers["Pragma"] = "no-cache"
                    response_headers["X-Robots-Tag"] = "noindex"
                if protected_media:
                    response_headers["Cache-Control"] = "private, no-store"
                if path.startswith("/media/"):
                    response_headers["Content-Security-Policy"] = "sandbox"
            await send(message)

        await self.app(scope, receive, protect_response)
