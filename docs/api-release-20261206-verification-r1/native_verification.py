"""
Asking to be verified: the native GRAM app's request flow, now on the website and in the admin.

A person sends a short selfie video, the badge they ask for and their consent to have it reviewed.
The video is kept like any other upload in the protected "posts" folder: only its owner can open
it through /media, and administrators open it through the review endpoint below. An administrator
approves (the account becomes verified, optionally with a tier, the same fields the admin user
sheet sets) or rejects with a note. One open request per account at a time.

Registered from main.py like native_extras: one reviewed line, no rewrite of the core.
No `from __future__ import annotations`: FastAPI must see the evaluated types.
"""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import DateTime, ForeignKey, String, select
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models import utcnow

Tier = Literal["official", "creator", "signal", "founder"]


class VerificationRequest(Base):
    """One request to be verified, with the evidence and the decision."""

    __tablename__ = "verification_requests"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    badge: Mapped[str] = mapped_column(String(16), default="VERIFIED")
    video_url: Mapped[str] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(12), default="pending", index=True)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    reviewer_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class VerificationRequestOut(BaseModel):
    id: uuid.UUID
    status: str
    badge: str
    note: str | None = None
    created_at: datetime
    reviewed_at: datetime | None = None


class VerificationStateOut(BaseModel):
    verified: bool
    request: VerificationRequestOut | None = None


class VerificationDecision(BaseModel):
    approve: bool
    tier: Tier | None = None
    note: Annotated[str | None, Field(max_length=300)] = None


def request_out(row: VerificationRequest) -> VerificationRequestOut:
    return VerificationRequestOut(
        id=row.id,
        status=row.status,
        badge=row.badge,
        note=row.note,
        created_at=row.created_at,
        reviewed_at=row.reviewed_at,
    )


def register(app: FastAPI) -> None:  # noqa: C901
    """Attach the routes. Called once, at the end of main.py."""
    import app.main as core

    session_dep, current_user, admin_user = core.SessionDep, core.CurrentUser, core.AdminUser

    class ReviewItemOut(VerificationRequestOut):
        user: core.UserCompact
        video: str

    async def latest(session: Any, user_id: uuid.UUID) -> VerificationRequest | None:
        return await session.scalar(
            select(VerificationRequest)
            .where(VerificationRequest.user_id == user_id)
            .order_by(VerificationRequest.created_at.desc())
            .limit(1)
        )

    @app.get(
        "/api/users/me/verification-request", response_model=VerificationStateOut, tags=["profiles"]
    )
    async def read_verification_request(
        session: session_dep, me: current_user
    ) -> VerificationStateOut:
        row = await latest(session, me.id)
        return VerificationStateOut(
            verified=bool(me.is_verified), request=request_out(row) if row else None
        )

    @app.post(
        "/api/users/me/verification-request", response_model=VerificationStateOut, tags=["profiles"]
    )
    async def send_verification_request(
        session: session_dep,
        me: current_user,
        video: Annotated[UploadFile, File()],
        consent: Annotated[str, Form()] = "",
        badge: Annotated[str, Form(max_length=16)] = "VERIFIED",
    ) -> VerificationStateOut:
        if consent.strip().lower() not in {"true", "1", "yes"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Нужно согласие на проверку видео",
            )
        if me.is_verified:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Аккаунт уже подтверждён"
            )
        previous = await latest(session, me.id)
        if previous is not None and previous.status == "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Заявка уже на рассмотрении"
            )
        limit = await core.upload_ceiling(session, me, core.MAX_VIDEO_BYTES)
        url = await core._store_video(video, "posts", me.id, limit)  # noqa: SLF001
        row = VerificationRequest(
            user_id=me.id, badge=badge.strip().upper() or "VERIFIED", video_url=url
        )
        session.add(row)
        await session.commit()
        await session.refresh(row)
        return VerificationStateOut(verified=False, request=request_out(row))

    @app.get("/api/admin/verification-requests", response_model=list[ReviewItemOut], tags=["admin"])
    async def list_verification_requests(
        session: session_dep,
        admin: admin_user,  # noqa: ARG001 - the dependency is the access check
        state: Literal["pending", "approved", "rejected"] = "pending",
    ) -> list[ReviewItemOut]:
        rows = (
            await session.execute(
                select(VerificationRequest, core.User)
                .join(core.User, core.User.id == VerificationRequest.user_id)
                .where(VerificationRequest.status == state)
                .order_by(VerificationRequest.created_at.asc())
                .limit(200)
            )
        ).all()
        return [
            ReviewItemOut(
                **request_out(row).model_dump(),
                user=core.compact_user(user),
                video=f"/api/admin/verification-requests/{row.id}/video",
            )
            for row, user in rows
        ]

    @app.api_route(
        "/api/admin/verification-requests/{request_id}/video",
        methods=["GET", "HEAD"],
        include_in_schema=False,
    )
    async def verification_video(
        request: Request,
        request_id: uuid.UUID,
        session: session_dep,
        admin: admin_user,  # noqa: ARG001 - the dependency is the access check
    ) -> Any:
        row = await session.get(VerificationRequest, request_id)
        if row is None or not row.video_url.startswith("/media/posts/"):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Файл не найден")
        name = row.video_url.removeprefix("/media/posts/")
        return await core._serve_upload(request, "posts", name, protected=True)  # noqa: SLF001

    @app.post(
        "/api/admin/verification-requests/{request_id}",
        response_model=VerificationRequestOut,
        tags=["admin"],
    )
    async def decide_verification_request(
        request_id: uuid.UUID,
        payload: VerificationDecision,
        session: session_dep,
        admin: admin_user,
    ) -> VerificationRequestOut:
        row = await session.get(VerificationRequest, request_id)
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Заявка не найдена")
        if row.status != "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Заявка уже рассмотрена"
            )
        user = await session.get(core.User, row.user_id)
        row.status = "approved" if payload.approve else "rejected"
        row.note = payload.note
        row.reviewer_id = admin.id
        row.reviewed_at = utcnow()
        if payload.approve and user is not None:
            user.is_verified = True
            if payload.tier is not None:
                user.verification_tier = payload.tier
        core._audit(  # noqa: SLF001
            session,
            admin,
            "verification_approved" if payload.approve else "verification_rejected",
            target_type="user",
            target_id=str(row.user_id),
            target_label=f"@{user.username}" if user else str(row.user_id),
            reason=payload.note,
        )
        await session.commit()
        await session.refresh(row)
        return request_out(row)

    # New routes must be matched before the core's "/api/users/{username}/..." routes.
    mine = {
        "/api/users/me/verification-request",
        "/api/admin/verification-requests",
        "/api/admin/verification-requests/{request_id}/video",
        "/api/admin/verification-requests/{request_id}",
    }
    added = [route for route in app.router.routes if getattr(route, "path", "") in mine]
    app.router.routes[:] = added + [route for route in app.router.routes if route not in added]
