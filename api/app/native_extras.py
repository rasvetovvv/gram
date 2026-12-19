"""
Account features the native GRAM app needs and the core API did not have yet.

Kept in one module so a production release adds it with a single reviewed line at the end of
main.py (`register(app)`), instead of rewriting main.py. Everything here reuses core rules —
reports go through `file_report`, handles through `_handle_conflict`, notification switches
through `muted_notification_kinds`, blocks through `_blocked_between` — so the website and the
app cannot drift apart on what is allowed.

New tables are created by `create_schema()` at startup like every other model.

No `from __future__ import annotations`: route signatures use dependency aliases that only exist
inside `register()`, and FastAPI must see the evaluated types.
"""

import re
import uuid
from datetime import datetime, timedelta
from typing import Annotated, Any, Literal

from fastapi import FastAPI, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    String,
    UniqueConstraint,
    and_,
    delete,
    func,
    or_,
    select,
)
from sqlalchemy.orm import Mapped, aliased, mapped_column

from app.db import Base
from app.models import utcnow

MAX_BEST_FRIENDS = 50
NEWCOMER_WINDOW_DAYS = 30
USERNAME_SHAPE = re.compile(r"^[a-z][a-z0-9_]{2,31}$")
NATIVE_NOTIFICATION_KEYS = ("enabled", "sound", "newPosts", "mentions")
LANGUAGES = ("ru", "uk", "en", "be", "id")


class NativePreferences(Base):
    """Account-level choices the website kept on the device only, now shared with the app."""

    __tablename__ = "native_user_prefs"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    language: Mapped[str | None] = mapped_column(String(8), nullable=True)
    screenshot_alerts: Mapped[bool] = mapped_column(Boolean, default=False)
    # Native-only notification switches (master switch, sound, new posts, mentions).
    notification_extras: Mapped[dict[str, bool]] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class BestFriend(Base):
    """«Лучшие друзья»: a private subset of one's mutual follows."""

    __tablename__ = "best_friends"
    __table_args__ = (UniqueConstraint("owner_id", "friend_id", name="uq_best_friend"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    friend_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AuthorNotificationMute(Base):
    """Notifications caused by this author are not shown to this account."""

    __tablename__ = "author_notification_mutes"
    __table_args__ = (UniqueConstraint("user_id", "author_id", name="uq_author_notification_mute"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class IdentityOut(BaseModel):
    email: str | None
    email_verified: bool
    two_factor_enabled: bool


class ReportCreate(BaseModel):
    target_type: Literal["user", "post", "comment", "message", "community"]
    target_id: Annotated[str, Field(min_length=1, max_length=80)]
    reason: Literal["spam", "abuse", "adult", "fraud", "violence", "other"]
    comment: Annotated[str | None, Field(max_length=300)] = None


class UsernameCheckOut(BaseModel):
    status: Literal["available", "taken", "own", "purchasable", "invalid"]
    issue: str | None = None


class PreferencesOut(BaseModel):
    language: str | None
    screenshot_alerts: bool
    notification_extras: dict[str, bool]


class PreferencesUpdate(BaseModel):
    language: Literal["ru", "uk", "en", "be", "id"] | None = None
    screenshot_alerts: bool | None = None
    notification_extras: dict[str, bool] | None = None


class MuteOut(BaseModel):
    muted: bool


class BestFriendsOut(BaseModel):
    usernames: list[str]
    max: int


class FriendsExtraOut(BaseModel):
    best_count: int
    max_best: int
    we_are_best: bool
    best: list[str]


def register(app: FastAPI) -> None:  # noqa: C901, PLR0915
    """Attach the routes. Called once, at the end of main.py, when the core is defined."""
    import app.main as core

    session_dep, current_user = core.SessionDep, core.CurrentUser
    user_model = core.User
    # Routes added below go first: "/api/users/newcomers" must not reach the core's
    # "/api/users/{username}" as a username.
    core_routes = list(app.router.routes)

    async def preferences_row(session: Any, user_id: uuid.UUID) -> NativePreferences:
        row = await session.get(NativePreferences, user_id)
        if row is None:
            row = NativePreferences(user_id=user_id, notification_extras={})
            session.add(row)
            await session.flush()
        return row

    async def muted_authors(session: Any, user_id: uuid.UUID) -> set[uuid.UUID]:
        return set(
            (
                await session.scalars(
                    select(AuthorNotificationMute.author_id).where(
                        AuthorNotificationMute.user_id == user_id
                    )
                )
            ).all()
        )

    async def target_user(session: Any, username: str, me: Any) -> Any:
        user = await core.resolve_user(session, username)
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Пользователь не найден"
            )
        if user.id == me.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Нельзя выбрать себя"
            )
        return user

    async def mutual_ids(session: Any, user_id: uuid.UUID) -> set[uuid.UUID]:
        back = aliased(core.Follow)
        return set(
            (
                await session.scalars(
                    select(core.Follow.following_id)
                    .join(
                        back,
                        and_(
                            back.follower_id == core.Follow.following_id,
                            back.following_id == user_id,
                        ),
                    )
                    .where(core.Follow.follower_id == user_id)
                )
            ).all()
        )

    @app.get("/api/auth/identity", response_model=IdentityOut, tags=["auth"])
    async def read_identity(session: session_dep, me: current_user) -> IdentityOut:
        """The signed-in account's own sign-in details; never anyone else's."""
        identity = await session.get(core.AuthIdentity, me.id)
        return IdentityOut(
            email=identity.email if identity else None,
            email_verified=bool(identity and identity.email_verified),
            two_factor_enabled=bool(identity and identity.totp_secret),
        )

    @app.get("/api/users/by-id/{user_id}", response_model=core.UserCompact, tags=["profiles"])
    async def read_user_by_id(user_id: uuid.UUID, session: session_dep, me: current_user) -> Any:
        """The same card a profile link shows, for clients that only hold an id."""
        user = await session.get(user_model, user_id)
        if user is None or (
            user.id != me.id and await core._blocked_between(session, me.id, user.id)  # noqa: SLF001
        ):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Пользователь не найден"
            )
        hidden = await core.presence_hidden_ids(session, [user.id])
        premium = await core.premium_user_ids(session, [user.id])
        return core.compact_user(
            user, is_premium=user.id in premium, hide_presence=user.id in hidden
        )

    @app.post(
        "/api/reports",
        response_model=core.DetailResponse,
        status_code=status.HTTP_201_CREATED,
        tags=["moderation"],
    )
    async def create_report(  # noqa: C901, PLR0912
        payload: ReportCreate, session: session_dep, me: current_user
    ) -> Any:
        """One entry point for complaints about anything; the same rules as each specific route."""
        body = core.PostReportCreate(reason=payload.reason, comment=payload.comment)
        target = payload.target_id
        if payload.target_type == "user":
            user = None
            try:
                user = await session.get(user_model, uuid.UUID(target))
            except ValueError:
                user = await core.resolve_user(session, target)
            if user is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Аккаунт не найден"
                )
            if user.id == me.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail="Нельзя пожаловаться на себя"
                )
            return await core.file_report(session, me, "user", user.username, body)
        try:
            target_uuid = uuid.UUID(target) if payload.target_type != "community" else None
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Не найдено") from exc
        if payload.target_type == "post":
            post = await session.get(core.Post, target_uuid)
            if post is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Публикация не найдена"
                )
            if post.author_id == me.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Нельзя пожаловаться на свою публикацию",
                )
            await core.require_post_access(session, post, me)
            target = str(post.id)
        elif payload.target_type == "comment":
            comment = await session.get(core.PostComment, target_uuid)
            if comment is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Комментарий не найден"
                )
            if comment.author_id == me.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Нельзя пожаловаться на свой комментарий",
                )
        elif payload.target_type == "message":
            message = await session.get(core.Message, target_uuid)
            if message is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Сообщение не найдено"
                )
            await core.require_chat_member(session, message.chat_id, me.id)
            if message.sender_id == me.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Нельзя пожаловаться на своё сообщение",
                )
        else:
            community = await session.scalar(
                select(core.Community).where(core.Community.slug == target)
            )
            if community is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Сообщество не найдено"
                )
            if community.owner_id == me.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Нельзя пожаловаться на своё сообщество",
                )
        return await core.file_report(session, me, payload.target_type, target, body)

    @app.get("/api/usernames/check", response_model=UsernameCheckOut, tags=["usernames"])
    async def check_username(
        session: session_dep,
        me: current_user,
        value: Annotated[str, Query(min_length=1, max_length=64)],
    ) -> UsernameCheckOut:
        """Whether a handle could become this account's, using the one shared namespace."""
        wanted = value.strip().removeprefix("@").lower()
        if not USERNAME_SHAPE.match(wanted):
            return UsernameCheckOut(
                status="invalid", issue="От 3 до 32 символов: латиница, цифры и _, начиная с буквы"
            )
        if wanted == me.username.lower():
            return UsernameCheckOut(status="own")
        asset = await session.scalar(
            select(core.UsernameAsset).where(func.lower(core.UsernameAsset.username) == wanted)
        )
        if asset is not None and asset.owner_id == me.id:
            return UsernameCheckOut(status="own")
        reason = await core._handle_conflict(session, wanted, user_id=me.id)  # noqa: SLF001
        if reason is None:
            return UsernameCheckOut(status="available")
        if asset is not None and asset.price is not None and asset.listed_at is not None:
            return UsernameCheckOut(status="purchasable", issue=reason)
        return UsernameCheckOut(status="taken", issue=reason)

    async def visible_notifications(session: Any, me: Any) -> Any:
        settings = await core.settings_for(session, me.id)
        muted_kinds = core.muted_notification_kinds(settings)
        query = (
            select(core.Notification, user_model)
            .outerjoin(user_model, core.Notification.actor_id == user_model.id)
            .where(core.Notification.user_id == me.id)
        )
        if muted_kinds:
            query = query.where(core.Notification.kind.notin_(muted_kinds))
        authors = await muted_authors(session, me.id)
        if authors:
            query = query.where(
                or_(
                    core.Notification.actor_id.is_(None), core.Notification.actor_id.notin_(authors)
                )
            )
        return query

    def notification_out(notification: Any, actor: Any) -> Any:
        return core.NotificationOut(
            id=notification.id,
            kind=notification.kind,
            text=notification.text,
            actor=core.compact_user(actor) if actor else None,
            entity_id=notification.entity_id,
            is_read=notification.is_read,
            read=notification.is_read,
            created_at=notification.created_at,
        )

    @app.get("/api/notifications/unread-count", tags=["notifications"])
    async def notifications_unread(session: session_dep, me: current_user) -> dict[str, int]:
        """Every unread notification the list would show, not only the latest page."""
        query = await visible_notifications(session, me)
        unread = query.where(core.Notification.is_read.is_(False)).subquery()
        return {
            "unread_count": int(await session.scalar(select(func.count()).select_from(unread)) or 0)
        }

    @app.get("/api/notifications/page", tags=["notifications"])
    async def notifications_page(
        session: session_dep,
        me: current_user,
        cursor: Annotated[str | None, Query(max_length=80)] = None,
        limit: Annotated[int, Query(ge=1, le=100)] = 50,
    ) -> dict[str, Any]:
        """The notification list in stable pages: newest first, ties broken by id."""
        query = await visible_notifications(session, me)
        if cursor:
            try:
                stamp, _, raw_id = cursor.partition("|")
                before_at, before_id = datetime.fromisoformat(stamp), uuid.UUID(raw_id)
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail="Некорректный курсор"
                ) from exc
            query = query.where(
                or_(
                    core.Notification.created_at < before_at,
                    and_(
                        core.Notification.created_at == before_at, core.Notification.id < before_id
                    ),
                )
            )
        rows = (
            await session.execute(
                query.order_by(
                    core.Notification.created_at.desc(), core.Notification.id.desc()
                ).limit(limit + 1)
            )
        ).all()
        more = len(rows) > limit
        rows = rows[:limit]
        last = rows[-1][0] if rows else None
        return {
            "items": [notification_out(n, a) for n, a in rows],
            "next_cursor": f"{last.created_at.isoformat()}|{last.id}" if more and last else None,
        }

    @app.get("/api/users/me/preferences", response_model=PreferencesOut, tags=["profiles"])
    async def read_preferences(session: session_dep, me: current_user) -> PreferencesOut:
        row = await preferences_row(session, me.id)
        await session.commit()
        return PreferencesOut(
            language=row.language,
            screenshot_alerts=row.screenshot_alerts,
            notification_extras=dict(row.notification_extras or {}),
        )

    @app.patch("/api/users/me/preferences", response_model=PreferencesOut, tags=["profiles"])
    async def update_preferences(
        payload: PreferencesUpdate, session: session_dep, me: current_user
    ) -> PreferencesOut:
        """Only the fields sent change; unknown notification switches are refused, not dropped."""
        row = await preferences_row(session, me.id)
        changes = payload.model_dump(exclude_unset=True)
        if "language" in changes:
            row.language = changes["language"]
        if changes.get("screenshot_alerts") is not None:
            row.screenshot_alerts = changes["screenshot_alerts"]
        if changes.get("notification_extras") is not None:
            unknown = set(changes["notification_extras"]) - set(NATIVE_NOTIFICATION_KEYS)
            if unknown:
                raise HTTPException(
                    status_code=422,
                    detail="Неизвестная настройка уведомлений: " + ", ".join(sorted(unknown)),
                )
            row.notification_extras = {
                **(row.notification_extras or {}),
                **changes["notification_extras"],
            }
        await session.commit()
        return PreferencesOut(
            language=row.language,
            screenshot_alerts=row.screenshot_alerts,
            notification_extras=dict(row.notification_extras or {}),
        )

    @app.get(
        "/api/users/{username}/notification-mute", response_model=MuteOut, tags=["notifications"]
    )
    async def read_author_mute(username: str, session: session_dep, me: current_user) -> MuteOut:
        author = await target_user(session, username, me)
        found = await session.scalar(
            select(AuthorNotificationMute.id).where(
                AuthorNotificationMute.user_id == me.id,
                AuthorNotificationMute.author_id == author.id,
            )
        )
        return MuteOut(muted=found is not None)

    @app.put(
        "/api/users/{username}/notification-mute", response_model=MuteOut, tags=["notifications"]
    )
    async def mute_author(username: str, session: session_dep, me: current_user) -> MuteOut:
        author = await target_user(session, username, me)
        exists = await session.scalar(
            select(AuthorNotificationMute.id).where(
                AuthorNotificationMute.user_id == me.id,
                AuthorNotificationMute.author_id == author.id,
            )
        )
        if exists is None:
            session.add(AuthorNotificationMute(user_id=me.id, author_id=author.id))
            await session.commit()
        return MuteOut(muted=True)

    @app.delete(
        "/api/users/{username}/notification-mute", response_model=MuteOut, tags=["notifications"]
    )
    async def unmute_author(username: str, session: session_dep, me: current_user) -> MuteOut:
        author = await target_user(session, username, me)
        await session.execute(
            delete(AuthorNotificationMute).where(
                AuthorNotificationMute.user_id == me.id,
                AuthorNotificationMute.author_id == author.id,
            )
        )
        await session.commit()
        return MuteOut(muted=False)

    @app.get("/api/users/me/best-friends", response_model=BestFriendsOut, tags=["social graph"])
    async def read_best_friends(session: session_dep, me: current_user) -> BestFriendsOut:
        names = (
            await session.scalars(
                select(user_model.username)
                .join(BestFriend, BestFriend.friend_id == user_model.id)
                .where(BestFriend.owner_id == me.id)
                .order_by(BestFriend.created_at)
            )
        ).all()
        return BestFriendsOut(usernames=list(names), max=MAX_BEST_FRIENDS)

    @app.put(
        "/api/users/me/best-friends/{username}",
        response_model=BestFriendsOut,
        tags=["social graph"],
    )
    async def add_best_friend(
        username: str, session: session_dep, me: current_user
    ) -> BestFriendsOut:
        """Only a mutual follow can be a best friend, and only so many."""
        friend = await target_user(session, username, me)
        if friend.id not in await mutual_ids(session, me.id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="В лучшие друзья можно добавить только взаимного друга",
            )
        exists = await session.scalar(
            select(BestFriend.id).where(
                BestFriend.owner_id == me.id, BestFriend.friend_id == friend.id
            )
        )
        if exists is None:
            count = await session.scalar(
                select(func.count()).select_from(BestFriend).where(BestFriend.owner_id == me.id)
            )
            if int(count or 0) >= MAX_BEST_FRIENDS:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Не больше {MAX_BEST_FRIENDS} лучших друзей",
                )
            session.add(BestFriend(owner_id=me.id, friend_id=friend.id))
            await session.commit()
        return await read_best_friends(session, me)

    @app.delete(
        "/api/users/me/best-friends/{username}",
        response_model=BestFriendsOut,
        tags=["social graph"],
    )
    async def remove_best_friend(
        username: str, session: session_dep, me: current_user
    ) -> BestFriendsOut:
        friend = await target_user(session, username, me)
        await session.execute(
            delete(BestFriend).where(
                BestFriend.owner_id == me.id, BestFriend.friend_id == friend.id
            )
        )
        await session.commit()
        return await read_best_friends(session, me)

    @app.get(
        "/api/users/{username}/friends/extra", response_model=FriendsExtraOut, tags=["social graph"]
    )
    async def friends_extra(
        username: str, session: session_dep, me: current_user
    ) -> FriendsExtraOut:
        """Best-friend facts for a friends screen.

        The owner sees the list; anyone else only whether they are on it.
        """
        owner = await core.resolve_user(session, username)
        if owner is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Пользователь не найден"
            )
        rows = (
            await session.execute(
                select(BestFriend.friend_id, user_model.username)
                .join(user_model, user_model.id == BestFriend.friend_id)
                .where(BestFriend.owner_id == owner.id)
            )
        ).all()
        mine = owner.id == me.id
        return FriendsExtraOut(
            best_count=len(rows) if mine else 0,
            max_best=MAX_BEST_FRIENDS if mine else 0,
            we_are_best=any(friend_id == me.id for friend_id, _ in rows) and not mine,
            best=[name for _, name in rows] if mine else [],
        )

    @app.get("/api/users/newcomers", response_model=list[core.UserCompact], tags=["profiles"])
    async def newcomers(
        session: session_dep, me: current_user, limit: Annotated[int, Query(ge=1, le=50)] = 20
    ) -> Any:
        """People who joined in the last month, newest first, minus followed or walled off."""
        since = utcnow() - timedelta(days=NEWCOMER_WINDOW_DAYS)
        followed = select(core.Follow.following_id).where(core.Follow.follower_id == me.id)
        walled = await core.blocked_pair_ids(session, me.id)
        users = (
            await session.scalars(
                select(user_model)
                .where(
                    user_model.joined_at >= since,
                    user_model.id != me.id,
                    user_model.id.not_in(followed),
                    user_model.banned_at.is_(None),
                )
                .order_by(user_model.joined_at.desc())
                .limit(limit + len(walled))
            )
        ).all()
        users = [user for user in users if user.id not in walled][:limit]
        hidden = await core.presence_hidden_ids(session, [user.id for user in users])
        return [core.compact_user(user, hide_presence=user.id in hidden) for user in users]

    @app.get("/api/users/suggestions", response_model=list[core.UserCompact], tags=["profiles"])
    async def interest_suggestions(
        session: session_dep,
        me: current_user,
        interests: Annotated[str, Query(max_length=400)] = "",
        limit: Annotated[int, Query(ge=1, le=30)] = 12,
    ) -> Any:
        """People sharing the chosen interests, most followed first; usual picks otherwise."""
        wanted = {item.strip().lower() for item in interests.split(",") if item.strip()}
        followed = select(core.Follow.following_id).where(core.Follow.follower_id == me.id)
        walled = await core.blocked_pair_ids(session, me.id)
        rows = (
            await session.execute(
                select(user_model, core.UserPreferences.interests)
                .outerjoin(core.UserPreferences, core.UserPreferences.user_id == user_model.id)
                .where(
                    user_model.id != me.id,
                    user_model.id.not_in(followed),
                    user_model.banned_at.is_(None),
                )
                .order_by(user_model.followers_count.desc())
                .limit(500)
            )
        ).all()
        scored = []
        for user, theirs in rows:
            if user.id in walled:
                continue
            overlap = len(wanted & {str(item).lower() for item in (theirs or [])})
            scored.append((overlap, user))
        scored.sort(key=lambda pair: -pair[0])
        picked = [user for overlap, user in scored if overlap or not wanted][:limit] or [
            user for _, user in scored
        ][:limit]
        hidden = await core.presence_hidden_ids(session, [user.id for user in picked])
        return [core.compact_user(user, hide_presence=user.id in hidden) for user in picked]

    # The website's list honours author mutes too: replace the core reader in place so both
    # clients see the same notifications.
    for route in app.router.routes:
        if getattr(route, "path", None) == "/api/notifications" and "GET" in getattr(
            route, "methods", ()
        ):
            original = route.endpoint

            async def read_notifications_without_muted(
                session: session_dep,
                me: current_user,
                limit: Annotated[int, Query(ge=1, le=100)] = 50,
            ) -> Any:
                query = await visible_notifications(session, me)
                rows = (
                    await session.execute(
                        query.order_by(core.Notification.created_at.desc()).limit(limit)
                    )
                ).all()
                return [notification_out(n, a) for n, a in rows]

            read_notifications_without_muted.__doc__ = original.__doc__
            app.router.routes.remove(route)
            core_routes.remove(route)
            app.add_api_route(
                "/api/notifications",
                read_notifications_without_muted,
                methods=["GET"],
                response_model=list[core.NotificationOut],
                tags=["notifications"],
            )
            break
    from app.native_orgs import register_organizations

    register_organizations(app, core)
    from app.native_bots import register_bots

    register_bots(app, core)
    from app.native_posts import register_posts

    register_posts(app, core)
    added = [route for route in app.router.routes if route not in core_routes]
    app.router.routes[:] = added + core_routes
