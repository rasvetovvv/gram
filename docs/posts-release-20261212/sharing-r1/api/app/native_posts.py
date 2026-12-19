"""Post/thread APIs shared by native GRAM and the web, using the core visibility rules."""

import base64
import json
import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import FastAPI, HTTPException, Query
from sqlalchemy import and_, func, or_, select


def thread_cursor(value: dict[str, Any]) -> str:
    return (
        base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode())
        .decode()
        .rstrip("=")
    )


def read_thread_cursor(value: str) -> dict[str, Any]:
    try:
        result = json.loads(base64.urlsafe_b64decode(value + "=" * (-len(value) % 4)))
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail="Некорректная страница комментариев") from exc
    if not isinstance(result, dict):
        raise HTTPException(status_code=400, detail="Некорректная страница комментариев")
    return result


def register_posts(app: FastAPI, core: Any) -> None:  # noqa: C901, PLR0915
    from app.native_post_share import register_sharing

    register_sharing(app, core)
    session_dep, current_user = core.SessionDep, core.CurrentUser
    comment_model, user_model = core.PostComment, core.User

    async def visible_comment(session: Any, me: Any, comment_id: uuid.UUID) -> tuple[Any, Any, Any]:
        comment = await session.get(comment_model, comment_id)
        if comment is None:
            raise HTTPException(status_code=404, detail="Комментарий не найден")
        post = await session.get(core.Post, comment.post_id)
        if post is None:
            raise HTTPException(status_code=404, detail="Публикация не найдена")
        await core.require_post_access(session, post, me)
        if comment.author_id in await core.blocked_pair_ids(session, me.id) or (
            comment.hidden_at is not None and comment.author_id != me.id and not me.is_admin
        ):
            raise HTTPException(status_code=404, detail="Комментарий не найден")
        return comment, post, await session.get(user_model, comment.author_id)

    async def decorate(session: Any, post: Any, comments: list[Any]) -> list[dict[str, Any]]:
        parent_ids = {row.parent_id for row in comments if row.parent_id is not None}
        parents = (
            dict(
                (
                    await session.execute(
                        select(comment_model.id, user_model.display_name)
                        .join(user_model, user_model.id == comment_model.author_id)
                        .where(comment_model.id.in_(parent_ids))
                    )
                ).all()
            )
            if parent_ids
            else {}
        )
        return [
            {
                **row.model_dump(mode="json"),
                "post_author_id": str(post.author_id),
                "reply_to_display_name": parents.get(row.parent_id),
            }
            for row in comments
        ]

    async def page(  # noqa: C901, PLR0913, PLR0917
        session: Any,
        me: Any,
        post_id: uuid.UUID,
        sort: str,
        cursor: str | None,
        limit: int,
        parent_id: uuid.UUID | None = None,
    ) -> dict[str, Any]:
        post = await session.get(core.Post, post_id)
        if post is None:
            raise HTTPException(status_code=404, detail="Публикация не найдена")
        await core.require_post_access(session, post, me)
        weight = (
            select(func.count())
            .select_from(core.PostCommentLike)
            .where(core.PostCommentLike.comment_id == comment_model.id)
            .correlate_except(core.PostCommentLike)
            .scalar_subquery()
        )
        query = (
            select(comment_model, user_model, weight)
            .join(user_model, comment_model.author_id == user_model.id)
            .where(
                comment_model.post_id == post_id,
                comment_model.parent_id == parent_id
                if parent_id
                else comment_model.parent_id.is_(None),
                comment_model.author_id.not_in(await core.blocked_pair_ids(session, me.id)),
            )
        )
        if not me.is_admin:
            query = query.where(
                or_(comment_model.hidden_at.is_(None), comment_model.author_id == me.id)
            )
        if cursor:
            mark = read_thread_cursor(cursor)
            if (
                mark.get("post") != str(post_id)
                or mark.get("sort") != sort
                or mark.get("parent") != str(parent_id)
            ):
                raise HTTPException(status_code=400, detail="Страница относится к другой ветке")
            try:
                at, row_id = datetime.fromisoformat(mark["at"]), uuid.UUID(mark["id"])
                rank = int(mark["rank"])
            except (KeyError, ValueError, TypeError) as exc:
                raise HTTPException(
                    status_code=400, detail="Страница относится к другой ветке"
                ) from exc
            older = or_(
                comment_model.created_at < at,
                and_(comment_model.created_at == at, comment_model.id < row_id),
            )
            if sort == "old":
                query = query.where(
                    or_(
                        comment_model.created_at > at,
                        and_(comment_model.created_at == at, comment_model.id > row_id),
                    )
                )
            elif sort == "top":
                query = query.where(or_(weight < rank, and_(weight == rank, older)))
            else:
                query = query.where(older)
        if sort == "old":
            query = query.order_by(comment_model.created_at, comment_model.id)
        elif sort == "top":
            query = query.order_by(
                weight.desc(), comment_model.created_at.desc(), comment_model.id.desc()
            )
        else:
            query = query.order_by(comment_model.created_at.desc(), comment_model.id.desc())
        rows = list((await session.execute(query.limit(limit + 1))).all())
        more = len(rows) > limit
        rows = rows[:limit]
        comments = await core.render_comments(session, post, [(c, u) for c, u, _ in rows], me)
        next_cursor = None
        if more and rows:
            last, _, rank = rows[-1]
            next_cursor = thread_cursor(
                {
                    "post": str(post_id),
                    "parent": str(parent_id),
                    "sort": sort,
                    "at": last.created_at.isoformat(),
                    "id": str(last.id),
                    "rank": rank,
                }
            )
        return {
            "comments": await decorate(session, post, comments),
            "has_more": more,
            "next_cursor": next_cursor,
            "limit": limit,
        }

    @app.get("/api/feed/{post_id}/viewers", tags=["feed"])
    async def viewers(
        post_id: uuid.UUID,
        session: session_dep,
        me: current_user,
        limit: Annotated[int, Query(ge=1, le=100)] = 100,
    ) -> list[dict[str, Any]]:
        post = await core._own_post(session, post_id, me)  # noqa: SLF001
        await core.require_post_access(session, post, me)
        excluded = {me.id, *await core.blocked_pair_ids(session, me.id)}
        view = core.PostView
        rows = (
            await session.execute(
                select(user_model, view.created_at)
                .join(view, view.user_id == user_model.id)
                .where(
                    view.post_id == post.id,
                    user_model.id.notin_(excluded),
                    user_model.banned_at.is_(None),
                )
                .order_by(view.created_at.desc(), view.id.desc())
                .limit(limit)
            )
        ).all()
        ids = [user.id for user, _ in rows]
        hidden = await core.presence_hidden_ids(session, ids)
        premium = await core.premium_user_ids(session, ids)
        gifts = await core.name_gift_map(session, ids)
        following = set(
            await session.scalars(
                select(core.Follow.following_id).where(
                    core.Follow.follower_id == me.id, core.Follow.following_id.in_(ids)
                )
            )
        )
        return [
            {
                **core.compact_user(
                    user,
                    is_premium=user.id in premium,
                    hide_presence=user.id in hidden,
                    name_gift=gifts.get(user.id),
                ).model_dump(mode="json"),
                "is_following": user.id in following,
                "viewed_at": viewed_at,
            }
            for user, viewed_at in rows
        ]

    @app.post("/api/feed/{post_id}/not-interested", tags=["feed"])
    async def not_interested(
        post_id: uuid.UUID, scope: Literal["post", "author"], session: session_dep, me: current_user
    ) -> Any:
        post = await session.get(core.Post, post_id)
        if post is None:
            raise HTTPException(404, "Публикация не найдена")
        await core.require_post_access(session, post, me)
        target = post.author_id if scope == "author" else post.id
        return await core.hide_feed_target(scope, target, session, me)

    @app.get("/api/feed/{post_id}/comments/page", tags=["feed"])
    async def comment_page(  # noqa: PLR0913, PLR0917
        post_id: uuid.UUID,
        session: session_dep,
        me: current_user,
        sort: Literal["new", "old", "top"] = "new",
        cursor: Annotated[str | None, Query(max_length=1000)] = None,
        limit: Annotated[int, Query(ge=1, le=100)] = 100,
    ) -> Any:
        return await page(session, me, post_id, sort, cursor, limit)

    @app.get("/api/comments/{comment_id}", tags=["feed"])
    async def comment_context(comment_id: uuid.UUID, session: session_dep, me: current_user) -> Any:
        comment, post, author = await visible_comment(session, me, comment_id)
        rendered = await core.render_comments(session, post, [(comment, author)], me)
        return (await decorate(session, post, rendered))[0]

    @app.post("/api/feed/{post_id}/comments/native", status_code=201, tags=["feed"])
    async def create(
        post_id: uuid.UUID,
        payload: core.PostCommentCreate,
        session: session_dep,
        me: current_user,
    ) -> Any:
        rendered = await core.create_comment(post_id, payload, session, me)
        post = await session.get(core.Post, post_id)
        return (await decorate(session, post, [rendered]))[0]

    @app.get("/api/comments/{comment_id}/replies", tags=["feed"])
    async def replies(
        comment_id: uuid.UUID,
        session: session_dep,
        me: current_user,
        cursor: Annotated[str | None, Query(max_length=1000)] = None,
        limit: Annotated[int, Query(ge=1, le=100)] = 100,
    ) -> Any:
        _, post, _ = await visible_comment(session, me, comment_id)
        return await page(session, me, post.id, "old", cursor, limit, comment_id)

    @app.patch("/api/comments/{comment_id}", tags=["feed"])
    async def edit(
        comment_id: uuid.UUID,
        payload: core.PostCommentEdit,
        session: session_dep,
        me: current_user,
    ) -> Any:
        comment, post, _ = await visible_comment(session, me, comment_id)
        rendered = await core.edit_comment(post.id, comment.id, payload, session, me)
        return (await decorate(session, post, [rendered]))[0]

    @app.delete("/api/comments/{comment_id}", response_model=core.DetailResponse, tags=["feed"])
    async def remove(comment_id: uuid.UUID, session: session_dep, me: current_user) -> Any:
        comment, post, _ = await visible_comment(session, me, comment_id)
        return await core.delete_comment(post.id, comment.id, session, me)

    @app.post("/api/comments/{comment_id}/like", tags=["feed"])
    async def like(comment_id: uuid.UUID, session: session_dep, me: current_user) -> Any:
        comment, post, _ = await visible_comment(session, me, comment_id)
        return await core.toggle_comment_like(post.id, comment.id, session, me)
