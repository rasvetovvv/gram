"""
Who sees what on a profile, person by person: the privacy screen of the native GRAM app, now
the website's too.

Seven rules: LAST_SEEN, PROFILE_PHOTO, BIO, GIFTS, BIRTHDAY, CALLS, MESSAGES. Each has an
audience (everyone, following = people the owner follows, nobody) and two exception lists:
people who always may and people who never may.

MESSAGES, LAST_SEEN and BIRTHDAY keep their audience in the existing account settings
(who_can_message, show_online, show_birthday), so the settings screen and every list that hides
presence keep working as before; LAST_SEEN and BIRTHDAY stay everyone/nobody for that reason.
This module adds the exceptions and the rules the core did not have, and applies them where
another person is shown a profile (render_profile, _birthday_visible), where a chat is opened
(refuse_if_closed_inbox) and where a gift showcase is listed (GET /api/gifts?owner=). CALLS is
stored for the app; GRAM has no calls to refuse yet.

Registered from main.py like native_extras: one reviewed line, no rewrite of the core.
No `from __future__ import annotations`: FastAPI must see the evaluated types.
"""

import uuid
from datetime import datetime
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import JSON, DateTime, ForeignKey, String, UniqueConstraint, func, select
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models import utcnow

RULES = ("LAST_SEEN", "PROFILE_PHOTO", "BIO", "GIFTS", "BIRTHDAY", "CALLS", "MESSAGES")
TWO_WAY = {"LAST_SEEN", "BIRTHDAY"}  # everyone or nobody: lists elsewhere read the plain switch
MAX_EXCEPTIONS = 100
Audience = Literal["everyone", "following", "nobody"]
RuleKey = Literal["LAST_SEEN", "PROFILE_PHOTO", "BIO", "GIFTS", "BIRTHDAY", "CALLS", "MESSAGES"]


class PrivacyRule(Base):
    """One owner's rule: an audience plus people always or never allowed."""

    __tablename__ = "privacy_rules"
    __table_args__ = (UniqueConstraint("owner_id", "rule", name="uq_privacy_rule"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    rule: Mapped[str] = mapped_column(String(16))
    audience: Mapped[str] = mapped_column(String(12), default="everyone")
    allow_ids: Mapped[list[str]] = mapped_column(JSON, default=list)
    deny_ids: Mapped[list[str]] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class PrivacyRuleUpdate(BaseModel):
    audience: Audience
    allow_ids: list[uuid.UUID] = Field(default_factory=list, max_length=MAX_EXCEPTIONS)
    deny_ids: list[uuid.UUID] = Field(default_factory=list, max_length=MAX_EXCEPTIONS)


def register(app: FastAPI) -> None:  # noqa: C901, PLR0915
    """Attach the routes and the checks. Called once, at the end of main.py."""
    import app.main as core

    session_dep, current_user = core.SessionDep, core.CurrentUser

    class PrivacyRuleOut(BaseModel):
        rule: str
        audience: str
        allow: list[core.UserCompact]
        deny: list[core.UserCompact]

    class PrivacyRulesOut(BaseModel):
        rules: list[PrivacyRuleOut]

    async def rows_for(session: Any, owner_id: uuid.UUID) -> dict[str, PrivacyRule]:
        found = await session.scalars(select(PrivacyRule).where(PrivacyRule.owner_id == owner_id))
        return {row.rule: row for row in found.all()}

    def audience_of(rule: str, row: PrivacyRule | None, settings: Any) -> str:
        if rule == "MESSAGES":
            return (settings.who_can_message if settings is not None else None) or "everyone"
        if rule == "LAST_SEEN":
            return "everyone" if settings is None or settings.show_online else "nobody"
        if rule == "BIRTHDAY":
            return "everyone" if settings is None or settings.show_birthday else "nobody"
        return row.audience if row is not None else "everyone"

    async def follows(session: Any, owner_id: uuid.UUID, viewer_id: uuid.UUID) -> bool:
        link = await session.scalar(
            select(core.Follow.id).where(
                core.Follow.follower_id == owner_id, core.Follow.following_id == viewer_id
            )
        )
        return link is not None

    async def may_see(  # noqa: PLR0913, PLR0917
        session: Any,
        owner: Any,
        viewer: Any,
        rule: str,
        rows: dict[str, PrivacyRule],
        settings: Any,
    ) -> bool:
        if viewer.id == owner.id:
            return True
        row = rows.get(rule)
        if row is not None and str(viewer.id) in (row.deny_ids or []):
            return False
        if row is not None and str(viewer.id) in (row.allow_ids or []):
            return True
        audience = audience_of(rule, row, settings)
        if audience == "everyone":
            return True
        if audience == "nobody":
            return False
        return await follows(session, owner.id, viewer.id)

    # -- the checks, wrapped around the core's own ------------------------------------------
    core_render_profile = core.render_profile
    core_birthday_visible = core._birthday_visible  # noqa: SLF001
    core_refuse_if_closed_inbox = core.refuse_if_closed_inbox

    async def render_profile(session: Any, user: Any, me: Any) -> Any:
        profile = await core_render_profile(session, user, me)
        if user.id == me.id:
            return profile
        rows = await rows_for(session, user.id)
        settings = await session.get(core.UserSettings, user.id)
        if not await may_see(session, user, me, "PROFILE_PHOTO", rows, settings):
            profile.avatar_url = None
        if not await may_see(session, user, me, "BIO", rows, settings):
            profile.bio = ""
        if not await may_see(session, user, me, "GIFTS", rows, settings):
            profile.featured_gift = None
            profile.cover_gifts = []
            profile.stickers = []
        presence = await may_see(session, user, me, "LAST_SEEN", rows, settings)
        if not presence:
            profile.is_online = False
            profile.last_seen_at = None
            profile.presence_hidden = True
        elif profile.presence_hidden:
            # Hidden for everyone, but this person is on the "always" list.
            details = await session.get(core.UserProfileDetails, user.id)
            seen = details.last_seen_at if details else None
            profile.presence_hidden = False
            profile.last_seen_at = seen
            profile.is_online = bool(
                user.is_online
                and seen
                and core._as_utc(seen) > core.utcnow() - core.PRESENCE_WINDOW  # noqa: SLF001
            )
        return profile

    async def birthday_visible(session: Any, user: Any, me: Any) -> bool:
        if user.id == me.id:
            return True
        rows = await rows_for(session, user.id)
        if "BIRTHDAY" not in rows:
            return await core_birthday_visible(session, user, me)
        settings = await session.get(core.UserSettings, user.id)
        return await may_see(session, user, me, "BIRTHDAY", rows, settings)

    async def refuse_if_closed_inbox(session: Any, target: Any, me: Any) -> None:
        if target.id != me.id:
            row = (await rows_for(session, target.id)).get("MESSAGES")
            if row is not None and str(me.id) in (row.deny_ids or []):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"@{target.username} не принимает сообщения",
                )
            if row is not None and str(me.id) in (row.allow_ids or []):
                return
        await core_refuse_if_closed_inbox(session, target, me)

    core.render_profile = render_profile
    core._birthday_visible = birthday_visible  # noqa: SLF001
    core.refuse_if_closed_inbox = refuse_if_closed_inbox

    # The gift showcase list is a route of its own; its handler is wrapped in place.
    for route in app.router.routes:
        if getattr(route, "path", None) == "/api/gifts" and "GET" in (
            getattr(route, "methods", None) or ()
        ):
            showcase = route.dependant.call

            async def gifts_with_privacy(
                *args: Any, _showcase: Any = showcase, **kwargs: Any
            ) -> Any:
                result = await _showcase(*args, **kwargs)
                owner_name, me, session = (
                    kwargs.get("owner"),
                    kwargs.get("me"),
                    kwargs.get("session"),
                )
                if not owner_name or me is None or session is None:
                    return result
                owner = await core.resolve_user(session, owner_name)
                if owner is None or owner.id == me.id:
                    return result
                rows = await rows_for(session, owner.id)
                settings = await session.get(core.UserSettings, owner.id)
                return result if await may_see(session, owner, me, "GIFTS", rows, settings) else []

            route.dependant.call = gifts_with_privacy

    # -- the owner's own screen ---------------------------------------------------------------
    async def people(session: Any, ids: list[str]) -> list[Any]:
        if not ids:
            return []
        wanted = [uuid.UUID(value) for value in ids]
        found = {
            user.id: user
            for user in (
                await session.scalars(select(core.User).where(core.User.id.in_(wanted)))
            ).all()
        }
        return [core.compact_user(found[value]) for value in wanted if value in found]

    async def rule_out(
        session: Any, rule: str, row: PrivacyRule | None, settings: Any
    ) -> PrivacyRuleOut:
        return PrivacyRuleOut(
            rule=rule,
            audience=audience_of(rule, row, settings),
            allow=await people(session, list(row.allow_ids or []) if row else []),
            deny=await people(session, list(row.deny_ids or []) if row else []),
        )

    @app.get("/api/users/me/privacy", response_model=PrivacyRulesOut, tags=["settings"])
    async def read_privacy(session: session_dep, me: current_user) -> PrivacyRulesOut:
        rows = await rows_for(session, me.id)
        settings = await core.settings_for(session, me.id)
        return PrivacyRulesOut(
            rules=[await rule_out(session, rule, rows.get(rule), settings) for rule in RULES]
        )

    @app.put("/api/users/me/privacy/{rule}", response_model=PrivacyRuleOut, tags=["settings"])
    async def save_privacy(
        rule: RuleKey, payload: PrivacyRuleUpdate, session: session_dep, me: current_user
    ) -> PrivacyRuleOut:
        if rule in TWO_WAY and payload.audience == "following":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Это видно либо всем, либо никому — добавьте исключения для отдельных людей",
            )
        allow, deny = list(dict.fromkeys(payload.allow_ids)), list(dict.fromkeys(payload.deny_ids))
        if set(allow) & set(deny):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Один человек не может быть сразу в обоих списках",
            )
        if me.id in allow or me.id in deny:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Нельзя выбрать себя"
            )
        everyone = set(allow) | set(deny)
        if everyone:
            known = int(
                await session.scalar(
                    select(func.count()).select_from(core.User).where(core.User.id.in_(everyone))
                )
                or 0
            )
            if known != len(everyone):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Пользователь не найден"
                )
        settings = await core.settings_for(session, me.id)
        if rule == "MESSAGES":
            settings.who_can_message = payload.audience
        elif rule == "LAST_SEEN":
            settings.show_online = payload.audience == "everyone"
        elif rule == "BIRTHDAY":
            settings.show_birthday = payload.audience == "everyone"
        row = (await rows_for(session, me.id)).get(rule)
        if row is None:
            row = PrivacyRule(owner_id=me.id, rule=rule)
            session.add(row)
        row.audience = payload.audience
        row.allow_ids = [str(value) for value in allow]
        row.deny_ids = [str(value) for value in deny]
        await session.commit()
        await session.refresh(settings)
        return await rule_out(session, rule, row, settings)

    # New routes must be matched before the core's "/api/users/{username}" catch-all.
    added = [
        route
        for route in app.router.routes
        if getattr(route, "path", "") in ("/api/users/me/privacy", "/api/users/me/privacy/{rule}")
    ]
    app.router.routes[:] = added + [route for route in app.router.routes if route not in added]
