"""User-owned GRAM bot identities and revocable API credentials.

A bot occupies a real User handle, so profile/chat/Stars identity is shared by both clients.
It has no password or human refresh session. Its secret is returned only on creation/rotation;
the database keeps a random public token ID and a hash. Token authentication is confined to
the bot API; it cannot turn a bot into its owner's account.
"""

import hashlib
import re
import secrets
import uuid
from datetime import datetime
from typing import Annotated, Any

from fastapi import FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, String, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, column_property, mapped_column

from app.db import Base
from app.models import utcnow

BOT_LIMIT = 10
MAX_COMMANDS = 100
USERNAME = re.compile(r"^[a-z][a-z0-9_]{2,31}$")
COMMAND = re.compile(r"^[a-z][a-z0-9_]{0,31}$")


class ManagedBot(Base):
    __tablename__ = "managed_bots"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    # Keep a disabled bot identity/history after owner deletion, never turn it into a person.
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True
    )
    description: Mapped[str] = mapped_column(String(512), default="")
    commands: Mapped[list[dict[str, str]]] = mapped_column(JSON, default=list)
    privacy_mode: Mapped[bool] = mapped_column(Boolean, default=True)
    can_join_groups: Mapped[bool] = mapped_column(Boolean, default=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    token_id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4, unique=True)
    token_hash: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class BotCommand(BaseModel):
    command: Annotated[str, Field(min_length=1, max_length=32)]
    description: Annotated[str, Field(min_length=1, max_length=256)]

    @field_validator("command")
    @classmethod
    def command_name(cls, value: str) -> str:
        if not COMMAND.fullmatch(value):
            raise ValueError("Команда — латинские буквы, цифры и _, без /, до 32 символов")
        return value

    @field_validator("description")
    @classmethod
    def description_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Укажите описание команды")
        return value.strip()


def bot_username(value: str) -> str:
    """The native creation screen sends a base; every bot handle ends with _bot."""
    value = value.strip().removeprefix("@").lower()
    if not value.endswith("_bot"):
        value += "_bot"
    if not USERNAME.fullmatch(value) or value == "_bot":
        raise ValueError("Ник бота — 3–32 символа: латинские буквы, цифры и _, окончание _bot")
    return value


class BotCreate(BaseModel):
    username_base: Annotated[str, Field(min_length=1, max_length=32)]
    display_name: Annotated[str, Field(min_length=1, max_length=80)]
    about: Annotated[str, Field(max_length=280)] = ""

    @field_validator("username_base")
    @classmethod
    def username_value(cls, value: str) -> str:
        return bot_username(value)

    @field_validator("display_name")
    @classmethod
    def display_value(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Укажите имя бота")
        return value.strip()


class BotPatch(BaseModel):
    display_name: Annotated[str | None, Field(min_length=1, max_length=80)] = None
    about: Annotated[str | None, Field(max_length=280)] = None
    description: Annotated[str | None, Field(max_length=512)] = None
    commands: Annotated[list[BotCommand] | None, Field(max_length=MAX_COMMANDS)] = None
    privacy_mode: bool | None = None
    can_join_groups: bool | None = None
    active: bool | None = None

    @field_validator("display_name")
    @classmethod
    def display_value(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Укажите имя бота")
        return value.strip() if value is not None else None

    @field_validator("commands")
    @classmethod
    def unique_commands(cls, value: list[BotCommand] | None) -> list[BotCommand] | None:
        if value is not None and len({c.command for c in value}) != len(value):
            raise ValueError("Команды не должны повторяться")
        return value


class BotOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    username: str
    display_name: str
    avatar_url: str | None
    about: str
    description: str
    token_id: uuid.UUID
    commands: list[BotCommand]
    webhook_url: str | None = None
    privacy_mode: bool
    can_join_groups: bool
    active: bool
    created_at: datetime
    verification_badge: str | None
    verification_status: str
    blocked: bool
    blocked_reason: str | None


class BotWithToken(BaseModel):
    bot: BotOut
    token: str


class BotWithdrawal(BaseModel):
    amount_stars: Annotated[int, Field(gt=0, le=2_000_000_000, strict=True)]


def issue_token(bot: ManagedBot) -> str:
    bot.token_id = uuid.uuid4()
    token = f"grambot_{bot.token_id.hex}.{secrets.token_urlsafe(32)}"
    bot.token_hash = hashlib.sha256(token.encode()).hexdigest()
    return token


def render_bot(bot: ManagedBot, user: Any) -> BotOut:
    return BotOut(
        id=bot.id,
        user_id=user.id,
        username=user.username,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        about=user.bio,
        description=bot.description,
        token_id=bot.token_id,
        commands=bot.commands,
        privacy_mode=bot.privacy_mode,
        can_join_groups=bot.can_join_groups,
        active=bot.active and bot.owner_id is not None and bot.deleted_at is None,
        created_at=bot.created_at,
        verification_badge=user.verification_tier if user.is_verified else None,
        verification_status="VERIFIED" if user.is_verified else "UNVERIFIED",
        blocked=user.banned_at is not None or bot.deleted_at is not None,
        blocked_reason=user.ban_reason,
    )


def register_bots(app: FastAPI, core: Any) -> None:  # noqa: C901, PLR0915
    session_dep, current_user = core.SessionDep, core.CurrentUser
    user_model = core.User
    # Read-only correlated properties keep every existing compact/profile/chat renderer aware
    # of bots, without adding nullable bot settings to every human's users row.
    for attribute, expression in {
        "is_bot": select(ManagedBot.id)
        .where(ManagedBot.user_id == user_model.id)
        .correlate_except(ManagedBot)
        .exists(),
        "bot_description": select(ManagedBot.description)
        .where(ManagedBot.user_id == user_model.id)
        .correlate_except(ManagedBot)
        .scalar_subquery(),
        "bot_commands": select(ManagedBot.commands)
        .where(ManagedBot.user_id == user_model.id)
        .correlate_except(ManagedBot)
        .scalar_subquery(),
    }.items():
        setattr(user_model, attribute, column_property(expression))

    original_group_rule = core._may_add_to_group  # noqa: SLF001

    async def bot_group_rule(session: Any, user: Any, inviter: Any) -> bool:
        bot = await session.scalar(select(ManagedBot).where(ManagedBot.user_id == user.id))
        if bot is not None and (
            not bot.can_join_groups or not bot.active or bot.deleted_at or bot.owner_id is None
        ):
            return False
        return await original_group_rule(session, user, inviter)

    core._may_add_to_group = bot_group_rule  # noqa: SLF001

    async def owned(session: Any, me: Any, bot_id: uuid.UUID) -> tuple[ManagedBot, Any]:
        bot = await session.scalar(
            select(ManagedBot)
            .where(
                ManagedBot.id == bot_id,
                ManagedBot.owner_id == me.id,
                ManagedBot.deleted_at.is_(None),
            )
            .with_for_update()
        )
        if bot is None:
            raise HTTPException(status_code=404, detail="Бот не найден")
        return bot, await session.get(user_model, bot.user_id)

    async def conflict(session: Any, username: str) -> str | None:
        # A collectible handle with no owner is still for sale, not a free bot identity.
        reason = await core._handle_conflict(session, username)  # noqa: SLF001
        if reason:
            return reason
        if await session.scalar(
            select(core.UsernameAsset.id).where(func.lower(core.UsernameAsset.username) == username)
        ):
            return "Коллекционный ник нельзя занять при создании бота"
        if await session.scalar(
            select(core.PendingRegistration.id).where(
                func.lower(core.PendingRegistration.username) == username,
                core.PendingRegistration.expires_at > utcnow(),
            )
        ):
            return "Ник ожидает подтверждения регистрации"
        return None

    @app.get("/api/bots/check-username", tags=["bots"])
    async def check_username(username: str, session: session_dep, me: current_user) -> Any:
        del me
        try:
            handle = bot_username(username)
        except ValueError:
            return {"status": "invalid", "username": username.strip().lower()}
        return {
            "status": "taken" if await conflict(session, handle) else "available",
            "username": handle,
        }

    @app.get("/api/bots", response_model=list[BotOut], tags=["bots"])
    async def list_bots(session: session_dep, me: current_user) -> Any:
        rows = (
            await session.execute(
                select(ManagedBot, user_model)
                .join(user_model, user_model.id == ManagedBot.user_id)
                .where(ManagedBot.owner_id == me.id, ManagedBot.deleted_at.is_(None))
                .order_by(ManagedBot.created_at)
            )
        ).all()
        return [render_bot(bot, user) for bot, user in rows]

    @app.post("/api/bots", response_model=BotWithToken, status_code=201, tags=["bots"])
    async def create_bot(payload: BotCreate, session: session_dep, me: current_user) -> Any:
        # Serialize this owner's quota checks, even for requests creating different handles.
        await session.scalar(select(user_model.id).where(user_model.id == me.id).with_for_update())
        count = await session.scalar(
            select(func.count())
            .select_from(ManagedBot)
            .where(ManagedBot.owner_id == me.id, ManagedBot.deleted_at.is_(None))
        )
        if count >= BOT_LIMIT:
            raise HTTPException(
                status_code=409, detail=f"На аккаунте может быть до {BOT_LIMIT} ботов"
            )
        reason = await conflict(session, payload.username_base)
        if reason:
            raise HTTPException(status_code=409, detail=reason)
        user = user_model(
            username=payload.username_base,
            display_name=payload.display_name,
            bio=payload.about,
            is_online=False,
        )
        session.add(user)
        try:
            await session.flush()
            session.add(core.UserSettings(user_id=user.id))
            bot = ManagedBot(
                owner_id=me.id,
                user_id=user.id,
                commands=[],
                description="",
                active=True,
                privacy_mode=True,
                can_join_groups=True,
            )
            token = issue_token(bot)
            session.add(bot)
            await session.flush()
            await session.commit()
        except IntegrityError as exc:
            await session.rollback()
            raise HTTPException(status_code=409, detail="Ник бота уже занят") from exc
        return BotWithToken(bot=render_bot(bot, user), token=token)

    @app.patch("/api/bots/{bot_id}", response_model=BotOut, tags=["bots"])
    async def edit_bot(
        bot_id: uuid.UUID, payload: BotPatch, session: session_dep, me: current_user
    ) -> Any:
        bot, user = await owned(session, me, bot_id)
        for key, value in payload.model_dump(exclude_unset=True).items():
            if value is None:
                raise HTTPException(status_code=422, detail=f"{key} не может быть null")
            if key == "display_name":
                user.display_name = value
            elif key == "about":
                user.bio = value
            else:
                setattr(bot, key, value)
        await session.commit()
        return render_bot(bot, user)

    @app.post("/api/bots/{bot_id}/token", response_model=BotWithToken, tags=["bots"])
    async def rotate_token(bot_id: uuid.UUID, session: session_dep, me: current_user) -> Any:
        bot, user = await owned(session, me, bot_id)
        token = issue_token(bot)
        await session.commit()
        return BotWithToken(bot=render_bot(bot, user), token=token)

    @app.delete("/api/bots/{bot_id}", response_model=core.DetailResponse, tags=["bots"])
    async def delete_bot(bot_id: uuid.UUID, session: session_dep, me: current_user) -> Any:
        bot, user = await owned(session, me, bot_id)
        wallet = await core._wallet_for_update(session, user.id)  # noqa: SLF001
        if wallet.balance:
            raise HTTPException(status_code=409, detail="Сначала выведите оставшиеся Stars бота")
        bot.active = False
        bot.deleted_at = utcnow()
        issue_token(bot)  # Discarded secret: all previous credentials stop working.
        user.banned_at = utcnow()
        user.ban_reason = "Бот удалён владельцем"
        # Messages retain their sender identity; the released public handle is not kept as an alias.
        user.username = "bot_deleted_" + user.id.hex[:20]
        await session.commit()
        return core.DetailResponse(detail="bot_deleted")

    @app.get("/api/bots/{bot_id}/revenue", tags=["bots"])
    async def revenue(bot_id: uuid.UUID, session: session_dep, me: current_user) -> Any:
        bot, _ = await owned(session, me, bot_id)
        wallet = await core._wallet_for_update(session, bot.user_id)  # noqa: SLF001
        entries = select(core.StarLedger).where(core.StarLedger.user_id == bot.user_id)
        rows = list(await session.scalars(entries))
        return {
            "total_stars": sum(max(row.amount, 0) for row in rows),
            "available_stars": wallet.balance,
            "pending_stars": 0,
            "withdrawn_stars": -sum(row.amount for row in rows if row.kind == "bot_withdraw"),
            # Internal GRAM Stars have no external settlement hold. No fabricated pending income.
            "hold_days": 0,
            "next_unlock_at": None,
        }

    @app.post("/api/bots/{bot_id}/withdraw", tags=["bots"])
    async def withdraw(
        bot_id: uuid.UUID,
        payload: BotWithdrawal,
        session: session_dep,
        me: current_user,
    ) -> Any:
        amount_stars = payload.amount_stars
        bot, _ = await owned(session, me, bot_id)
        wallets = {}
        for uid in sorted([bot.user_id, me.id], key=str):
            wallets[uid] = await core._wallet_for_update(session, uid)  # noqa: SLF001
        correlation = uuid.uuid4()
        core._ledger_change(  # noqa: SLF001
            session,
            wallets[bot.user_id],
            -amount_stars,
            kind="bot_withdraw",
            description="Вывод Stars владельцу бота",
            correlation_id=correlation,
            counterparty_id=me.id,
        )
        core._ledger_change(  # noqa: SLF001
            session,
            wallets[me.id],
            amount_stars,
            kind="bot_revenue",
            description="Доход бота",
            correlation_id=correlation,
            counterparty_id=bot.user_id,
        )
        await session.commit()
        return {"withdrawn": amount_stars, "balance": wallets[bot.user_id].balance}

    @app.get("/api/bot-api/me", response_model=BotOut, tags=["bot API"])
    async def bot_me(
        session: session_dep,
        authorization: Annotated[str | None, Header()] = None,
    ) -> Any:
        token = (authorization or "").removeprefix("Bearer ")
        match = re.fullmatch(r"grambot_([a-f0-9]{32})\.([A-Za-z0-9_-]{43})", token)
        bot = (
            await session.scalar(
                select(ManagedBot).where(ManagedBot.token_id == uuid.UUID(match[1]))
            )
            if match
            else None
        )
        if bot is None or not secrets.compare_digest(
            bot.token_hash, hashlib.sha256(token.encode()).hexdigest()
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail="Недействительный токен бота"
            )
        user = await session.get(user_model, bot.user_id)
        owner = await session.get(user_model, bot.owner_id) if bot.owner_id else None
        if not bot.active or bot.deleted_at or user.banned_at or owner is None or owner.banned_at:
            raise HTTPException(status_code=403, detail="Бот отключён или заблокирован")
        return render_bot(bot, user)
