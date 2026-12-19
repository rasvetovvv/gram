"""Send GRAM permalinks. A recipient opens the post under their own access rights."""

import hashlib
import json
import uuid
from datetime import timedelta
from typing import Annotated, Any, Literal

from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import delete, or_, select

from app.models import Chat, ChatMember, Community, CommunityMember, Follow, PostShareReceipt, User


class Destination(BaseModel):
    kind: Literal["user", "conversation", "channel", "broadcast"]
    id: uuid.UUID


class Share(BaseModel):
    targets: Annotated[list[Destination], Field(min_length=1, max_length=30)]
    comment: Annotated[str | None, Field(max_length=1000)] = None


def _broadcast_target(chat: Any, term: str) -> dict | None:
    if chat.kind != "channel" or not chat.can_publish or chat.is_secret:
        return None
    handle = chat.channel_handle if chat.is_public else None
    if term and term not in f"{chat.title} {handle or ''}".casefold():
        return None
    return {
        "kind": "broadcast",
        "id": chat.id,
        "title": chat.title,
        "username": handle,
        "avatar_url": chat.avatar_url,
    }


async def _targets(core: Any, session: Any, me: User, q: str) -> dict[str, list[dict]]:
    term = q.strip().lstrip("@").casefold()
    blocked = await core.blocked_pair_ids(session, me.id)
    conversations = []
    # The legacy "channels" array means community posts. Older apps can
    # safely ignore this additional array of broadcast conversations.
    broadcasts = []
    peers = set()
    for chat in await core.read_chats(session, me):
        if broadcast := _broadcast_target(chat, term):
            broadcasts.append(broadcast)
        if chat.kind not in ("group", "direct", "saved") or chat.is_secret:
            continue
        peer = chat.peer if chat.kind == "direct" else None
        if chat.kind == "direct" and peer is None:
            continue
        if chat.peer_blocked or chat.blocked_by_peer or (peer and peer.is_banned):
            continue
        if peer:
            peers.add(peer.id)
        username = peer.username if peer else ""
        if term and term not in f"{chat.title} {username}".casefold():
            continue
        conversations.append(
            {
                "kind": "conversation",
                "id": chat.id,
                "title": chat.title,
                "username": username,
                "avatar_url": chat.avatar_url or (peer.avatar_url if peer else None),
                "is_group": chat.is_group,
                "is_self": chat.kind == "saved",
            }
        )
    people = select(User).where(User.id.notin_(blocked | peers | {me.id}), User.banned_at.is_(None))
    if term:
        people = people.where(
            or_(
                User.username.icontains(term, autoescape=True),
                User.display_name.icontains(term, autoescape=True),
            )
        )
    else:
        people = people.where(
            User.id.in_(select(Follow.following_id).where(Follow.follower_id == me.id))
        )
    users = await session.scalars(people.order_by(User.username).limit(40))
    managed = select(Community).where(
        or_(
            Community.owner_id == me.id,
            Community.id.in_(
                select(CommunityMember.community_id).where(
                    CommunityMember.user_id == me.id, CommunityMember.role == "admin"
                )
            ),
        )
    )
    if term:
        managed = managed.where(
            or_(
                Community.title.icontains(term, autoescape=True),
                Community.slug.icontains(term, autoescape=True),
            )
        )
    channels = await session.scalars(managed.order_by(Community.slug).limit(50))
    return {
        "conversations": conversations[:100],
        "broadcasts": broadcasts[:100],
        "people": [
            {
                "kind": "user",
                "id": user.id,
                "title": user.display_name,
                "username": user.username,
                "avatar_url": user.avatar_url,
            }
            for user in users
        ],
        "channels": [
            {
                "kind": "channel",
                "id": channel.id,
                "title": channel.title,
                "username": channel.slug,
                "avatar_url": channel.avatar_url,
            }
            for channel in channels
        ],
    }


async def _broadcast(core: Any, session: Any, me: User, target: Destination) -> Chat:
    member = await core.require_chat_member(session, target.id, me.id)
    broadcast = await session.get(Chat, target.id)
    if broadcast is None or broadcast.kind != "channel" or broadcast.is_secret:
        raise HTTPException(403, "Этот чат не является каналом")
    core._require_channel_publisher(broadcast, member)  # noqa: SLF001
    return broadcast


async def _resolve(core: Any, session: Any, me: User, targets: list[Destination]) -> dict:
    """Resolve and validate every destination before staging any message."""
    result = {}
    for target in targets:
        if target.kind == "conversation":
            await core.require_chat_member(session, target.id, me.id)
            chat = await session.get(Chat, target.id)
            if chat is None or chat.kind not in ("group", "direct", "saved") or chat.is_secret:
                raise HTTPException(403, "Этот чат не поддерживает отправку поста")
            await core._refuse_if_blocked(session, chat, me)  # noqa: SLF001
            if chat.kind == "direct":
                peer = await session.scalar(
                    select(User)
                    .join(ChatMember, ChatMember.user_id == User.id)
                    .where(ChatMember.chat_id == chat.id, User.id != me.id)
                )
                if not peer or peer.banned_at:
                    raise HTTPException(403, "Получатель недоступен")
                # A person and their direct chat are the same destination.
                result["user", peer.id] = chat
            else:
                result[target.kind, target.id] = chat
        elif target.kind == "broadcast":
            result[target.kind, target.id] = await _broadcast(core, session, me, target)
        elif target.kind == "channel":
            channel = await session.get(Community, target.id)
            if not channel or not await core._can_manage_community(session, channel, me):  # noqa: SLF001
                raise HTTPException(403, "Нет права публикации в сообществе")
            result[target.kind, target.id] = channel
        else:
            person = await session.get(User, target.id)
            if not person or person.banned_at or person.id == me.id:
                raise HTTPException(403, "Получатель недоступен")
            await core.refuse_if_blocked_with(session, person.id, me)
            await core.refuse_if_closed_inbox(session, person, me)
            result.setdefault((target.kind, target.id), person)
    return result


async def _reserve(  # noqa: PLR0913, PLR0917
    core: Any, session: Any, me: User, post_id: uuid.UUID, comment: str, targets: dict
) -> bool:
    # Native b3 sends targets and comment only. Collapse exact retries for one minute.
    signature = json.dumps([str(post_id), comment, sorted((k, str(i)) for k, i in targets)])
    digest = hashlib.sha256(signature.encode()).hexdigest()
    now = core.utcnow()
    expired = now - timedelta(seconds=60)
    receipt = PostShareReceipt
    await session.execute(
        delete(receipt).where(receipt.sender_id == me.id, receipt.created_at < expired)
    )
    insert = core.sqlite_insert if session.get_bind().dialect.name == "sqlite" else core.pg_insert
    claimed = await session.scalar(
        insert(receipt)
        .values(sender_id=me.id, digest=digest, created_at=now, sent=len(targets))
        .on_conflict_do_nothing(index_elements=[receipt.sender_id, receipt.digest])
        .returning(receipt.sent)
    )
    return claimed is not None


def register_sharing(app: FastAPI, core: Any) -> None:
    session_dep, current_user = core.SessionDep, core.CurrentUser

    @app.get("/api/feed/share-targets", tags=["feed"])
    async def share_targets(
        session: session_dep, me: current_user, q: Annotated[str, Query(max_length=100)] = ""
    ) -> Any:
        return await _targets(core, session, me, q)

    @app.post("/api/feed/{post_id}/share", tags=["feed"])
    async def share_post(
        post_id: uuid.UUID, payload: Share, session: session_dep, me: current_user
    ) -> Any:
        post = await session.get(core.Post, post_id)
        if post is None:
            raise HTTPException(404, "Публикация не найдена")
        await core.require_post_access(session, post, me)
        if core._is_scheduled(post) or post.hidden_at:  # noqa: SLF001
            raise HTTPException(403, "Этой публикацией пока нельзя поделиться")
        destinations = await _resolve(core, session, me, payload.targets)
        comment = (payload.comment or "").strip()
        url = f"{core.SITE_PUBLIC_URL.rstrip('/')}/post/{post.id}"
        text = f"{comment}\n{url}" if comment else url
        if not await _reserve(core, session, me, post_id, comment, destinations):
            return {"sent": len(destinations), "replayed": True}
        queued = []
        for target in destinations.values():
            if isinstance(target, Community):
                # Only the permalink and explicit comment are public in the destination.
                session.add(core.Post(author_id=me.id, community_id=target.id, content=text))
                continue
            chat = target
            if isinstance(target, User):
                chat = await core._direct_chat_between(session, me, target)  # noqa: SLF001
                await session.flush()
            message = await core.create_chat_message(
                session, chat.id, me, text, defer_delivery=True
            )
            queued.append((chat.id, message))
        await session.commit()
        for chat_id, message in queued:
            await core.announce_chat_activity(session, chat_id, actor_id=message.sender_id)
            await core.chat_connections.broadcast(
                chat_id, {"type": "message", "message": core.broadcast_payload(message)}
            )
        return {"sent": len(destinations), "replayed": False}

    # The feed's UUID route must not consume the literal "share-targets" path.
    routes = app.router.routes
    route = next(r for r in routes if getattr(r, "endpoint", None) is share_targets)
    routes.remove(route)
    routes.insert(
        next(i for i, r in enumerate(routes) if getattr(r, "path", "") == "/api/feed/{post_id}"),
        route,
    )
