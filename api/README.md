# GRAM API

FastAPI + async SQLAlchemy service for real local accounts, social graph, feed, chats,
Stars, creator subscriptions, communities, collectible gifts, and username ownership.

## Local demo account

- Email: `leon@gram.local`
- Username: `leon`
- Password: `GramDemo!2026`

The password is local-only and can be overridden with `DEMO_PASSWORD`.

## Authentication

`POST /api/auth/register`, `/login`, `/refresh`, and `/logout` manage two HttpOnly
cookies: a short-lived JWT access credential and a rotating opaque refresh session.
Refresh credentials are stored only as SHA-256 hashes. Rotation revokes the previous
session, and reuse outside the grace window revokes that credential's rotation chain.
Passwords use Argon2 through `pwdlib`. Login limits apply before password verification
per client network and per account, and are held in memory per API worker.

Browser requests must use `credentials: "include"`. `Authorization: Bearer <JWT>` is
also supported for API clients. Set `CORS_ORIGINS` to the exact browser origins allowed
to send writes and open WebSockets. Behind a reverse proxy, set `FORWARDED_ALLOW_IPS`
to the proxy address or its dedicated CIDR and keep direct public access to the API
port closed. The application uses Uvicorn's trusted client address for rate limiting.

Configure `JWT_SECRET` (or `JWT_SECRET_FILE`) with a random value of at least 32 bytes.
Session cookies require HTTPS by default. `COOKIE_SECURE=false` is only accepted with
a loopback `SITE_PUBLIC_URL` for local development.

## Storage encryption

Set `REQUIRE_STORAGE_ENCRYPTION=true` and mount an independently backed-up, base64-encoded
32-byte key into the API container via `STORAGE_ENCRYPTION_KEY_FILE`. The API uses the key to read
encrypted chat text, posts, comments, drafts, notification text, and uploads. The key must survive
container replacement and must be kept separate from database and media backups. The application
decrypts these fields for authorized readers. Secret chat text additionally uses device-held keys.

Back up existing storage before enabling the key. After deploying the updated API, run
`python -m app.migrate_storage` using its configured environment to encrypt legacy rows and files.
It can be run again after interruptions. Keep the prior backup until the new storage has been
verified. Private media links are checked against the chat, post, or story on every request.

## Additive migrations

Startup calls SQLAlchemy `create_all()`. All new capabilities are represented by new
tables (`auth_identities`, `refresh_sessions`, `user_preferences`, `star_wallets`,
`star_ledger`, `follows`, `creator_subscriptions`, `communities`, collectible metadata,
provenance, and ownership history), while the original public tables remain unchanged.
This is an idempotent additive migration path for an existing PostgreSQL volume: it
does not drop, truncate, or recreate data. The seed then repairs the named demo rows and
renames the retired collectible while leaving user-created rows intact.

Uploaded PNG/JPG/WEBP avatars and covers are validated with Pillow, limited to 5 MB,
served under `/media`, and persisted in the Docker `gram_media` volume.

`POST /api/stars/top-up` is a local payment-provider simulator and is disabled by
default. `ENABLE_INTERNAL_LEDGER_TOPUPS=true` enables it for isolated development.

## Verification

```powershell
uv sync --all-groups
uv run ruff format --check app tests
uv run ruff check app tests
uv run ty check app
uv run pytest
```

OpenAPI is available at `http://localhost:8000/docs` when the Docker stack is running.
