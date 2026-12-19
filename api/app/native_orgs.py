"""
Organizations: a named badge an account wears on its profile, run by owners.

Before this GRAM had only a free-text «организация» line on the profile; the GRAM app (and the
reference) treat an organization as an entity with a badge, a creator, co-owners and members.

Rules, enforced here for the website and the app alike:
- one organization per account (membership is what the profile badge shows);
- creating costs Stars, and so does seating another owner — charged through the core wallet
  lock and ledger (`_wallet_for_update`, `_ledger_change`) in the same transaction, so a
  double tap cannot charge twice: the second request waits on the wallet lock and then finds
  its author already a member;
- owners manage members and the badge; only the creator seats or unseats owners, deletes the
  organization, and cannot simply leave it;
- a block between two people refuses adding one to the other's organization;
- an SVG glyph is stored as text, size-limited and refused if it carries script, event
  handlers or foreign content. Clients draw it as an image, never as inline HTML.
"""

import re
import uuid
from datetime import datetime
from typing import Annotated, Any, Literal, Self

from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import DateTime, ForeignKey, String, Text, UniqueConstraint, func, select
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models import utcnow

ORG_PRICE_STARS = 500
ORG_OWNER_PRICE_STARS = 100
ORG_OWNER_LIMIT = 5
ORG_MEMBER_LIMIT = 100
MIN_NAME_LENGTH = 2
MAX_LETTER_GLYPH = 2
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
UNSAFE_SVG = re.compile(
    r"<\s*script|<\s*foreignobject|\bon\w+\s*=|javascript:|<\s*iframe|<\s*image\b|href\s*=\s*[\"']?\s*(?!#)",
    re.IGNORECASE,
)


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(40))
    glyph_type: Mapped[str] = mapped_column(String(8), default="LETTER")
    glyph: Mapped[str | None] = mapped_column(String(16), nullable=True)
    glyph_svg: Mapped[str | None] = mapped_column(Text, nullable=True)
    glyph_color: Mapped[str] = mapped_column(String(8), default="AUTO")
    color_from: Mapped[str] = mapped_column(String(7), default="#6c5ce7")
    color_to: Mapped[str] = mapped_column(String(7), default="#a29bfe")
    creator_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class OrganizationMember(Base):
    __tablename__ = "organization_members"
    # One organization per account: the profile shows a single badge.
    __table_args__ = (UniqueConstraint("user_id", name="uq_organization_member_user"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    role: Mapped[str] = mapped_column(String(8), default="member")  # member | owner
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class OrganizationDraft(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=40)]
    glyph_type: Literal["LETTER", "EMOJI", "SVG"] = "LETTER"
    glyph: Annotated[str | None, Field(max_length=16)] = None
    glyph_svg: Annotated[str | None, Field(max_length=4096)] = None
    glyph_color: Literal["AUTO", "WHITE", "BLACK"] = "AUTO"
    color_from: str = "#6c5ce7"
    color_to: str = "#a29bfe"

    @field_validator("name")
    @classmethod
    def trimmed(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < MIN_NAME_LENGTH:
            raise ValueError("Название — от 2 до 40 символов")
        return value

    @field_validator("color_from", "color_to")
    @classmethod
    def hex_color(cls, value: str) -> str:
        if not HEX.match(value):
            raise ValueError("Цвет задаётся как #RRGGBB")
        return value.lower()

    @model_validator(mode="after")
    def glyph_matches_type(self) -> Self:
        if self.glyph_type == "SVG":
            svg = (self.glyph_svg or "").strip()
            if not svg.lower().startswith("<svg") or UNSAFE_SVG.search(svg):
                raise ValueError("SVG-значок должен быть простым рисунком без скриптов и ссылок")
            self.glyph_svg, self.glyph = svg, None
        else:
            glyph = (self.glyph or "").strip()
            if not glyph or (self.glyph_type == "LETTER" and len(glyph) > MAX_LETTER_GLYPH):
                raise ValueError("Укажите букву (до 2 символов) или эмодзи для значка")
            self.glyph, self.glyph_svg = glyph, None
        return self


class OrganizationBadgeOut(BaseModel):
    id: uuid.UUID
    name: str
    glyph_type: str
    glyph: str | None
    glyph_svg: str | None
    glyph_color: str
    color_from: str
    color_to: str


class OrganizationSummaryOut(OrganizationBadgeOut):
    members_count: int
    owners_count: int
    is_creator: bool


class OrganizationsOverviewOut(BaseModel):
    price_stars: int
    owner_price_stars: int
    owner_limit: int
    member_limit: int
    organizations: list[OrganizationSummaryOut]
    membership: OrganizationBadgeOut | None
    role: Literal["member", "owner", "creator"] | None


class OrganizationMemberOut(BaseModel):
    id: uuid.UUID
    username: str
    display_name: str
    avatar_url: str | None
    is_owner: bool
    is_creator: bool
    is_viewer: bool


class OrganizationCardOut(BaseModel):
    organization: OrganizationBadgeOut
    owner: OrganizationMemberOut | None
    members_count: int


class MemberAdd(BaseModel):
    username: Annotated[str, Field(min_length=1, max_length=64)]


class OwnerAdd(BaseModel):
    user_id: uuid.UUID


def badge(org: Organization) -> OrganizationBadgeOut:
    return OrganizationBadgeOut(
        id=org.id,
        name=org.name,
        glyph_type=org.glyph_type,
        glyph=org.glyph,
        glyph_svg=org.glyph_svg,
        glyph_color=org.glyph_color,
        color_from=org.color_from,
        color_to=org.color_to,
    )


def register_organizations(app: FastAPI, core: Any) -> None:  # noqa: C901, PLR0915
    session_dep, current_user, user_model = core.SessionDep, core.CurrentUser, core.User

    async def load(session: Any, org_id: uuid.UUID, *, lock: bool = False) -> Organization:
        query = select(Organization).where(Organization.id == org_id)
        org = await session.scalar(query.with_for_update() if lock else query)
        if org is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Организация не найдена"
            )
        return org

    async def membership_of(session: Any, user_id: uuid.UUID) -> OrganizationMember | None:
        return await session.scalar(
            select(OrganizationMember).where(OrganizationMember.user_id == user_id)
        )

    async def require_owner(session: Any, org: Organization, me: Any) -> None:
        mine = await membership_of(session, me.id)
        if (
            mine is None
            or mine.organization_id != org.id
            or (mine.role != "owner" and org.creator_id != me.id)
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Это могут сделать только владельцы организации",
            )

    async def counts(session: Any, org_id: uuid.UUID) -> tuple[int, int]:
        rows = (
            await session.execute(
                select(OrganizationMember.role, func.count())
                .where(OrganizationMember.organization_id == org_id)
                .group_by(OrganizationMember.role)
            )
        ).all()
        by_role = dict(rows)
        return sum(by_role.values()), by_role.get("owner", 0)

    def member_out(
        user: Any, row: OrganizationMember, org: Organization, me: Any
    ) -> OrganizationMemberOut:
        return OrganizationMemberOut(
            id=user.id,
            username=user.username,
            display_name=user.display_name,
            avatar_url=user.avatar_url,
            is_owner=row.role == "owner" or org.creator_id == user.id,
            is_creator=org.creator_id == user.id,
            is_viewer=user.id == me.id,
        )

    def charge(  # noqa: PLR0913, PLR0917
        session: Any, wallet: Any, amount: int, kind: str, description: str, org_id: uuid.UUID
    ) -> None:
        core._ledger_change(  # noqa: SLF001
            session,
            wallet,
            -amount,
            kind=kind,
            description=description,
            correlation_id=uuid.uuid4(),
            entity_type="organization",
            entity_id=str(org_id),
        )

    @app.get("/api/organizations", response_model=OrganizationsOverviewOut, tags=["organizations"])
    async def overview(session: session_dep, me: current_user) -> OrganizationsOverviewOut:
        mine = await membership_of(session, me.id)
        org = await session.get(Organization, mine.organization_id) if mine else None
        summaries = []
        role = None
        if org is not None:
            role = "creator" if org.creator_id == me.id else mine.role
            if role in {"owner", "creator"}:
                members, owners = await counts(session, org.id)
                summaries.append(
                    OrganizationSummaryOut(
                        **badge(org).model_dump(),
                        members_count=members,
                        owners_count=owners,
                        is_creator=org.creator_id == me.id,
                    )
                )
        return OrganizationsOverviewOut(
            price_stars=ORG_PRICE_STARS,
            owner_price_stars=ORG_OWNER_PRICE_STARS,
            owner_limit=ORG_OWNER_LIMIT,
            member_limit=ORG_MEMBER_LIMIT,
            organizations=summaries,
            membership=badge(org) if org else None,
            role=role,
        )

    @app.post(
        "/api/organizations",
        response_model=OrganizationBadgeOut,
        status_code=status.HTTP_201_CREATED,
        tags=["organizations"],
    )
    async def create_organization(
        payload: OrganizationDraft, session: session_dep, me: current_user
    ) -> OrganizationBadgeOut:
        wallet = await core._wallet_for_update(session, me.id)  # noqa: SLF001 - serialises this account's purchases
        if await membership_of(session, me.id) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Вы уже состоите в организации — сначала выйдите из неё",
            )
        org = Organization(creator_id=me.id, **payload.model_dump())
        session.add(org)
        await session.flush()
        charge(
            session,
            wallet,
            ORG_PRICE_STARS,
            "organization_create",
            f"Организация «{org.name}»",
            org.id,
        )
        session.add(OrganizationMember(organization_id=org.id, user_id=me.id, role="owner"))
        await session.commit()
        return badge(org)

    @app.delete(
        "/api/organizations/membership", response_model=core.DetailResponse, tags=["organizations"]
    )
    async def leave(session: session_dep, me: current_user) -> Any:
        row = await membership_of(session, me.id)
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Вы не состоите в организации"
            )
        org = await session.get(Organization, row.organization_id)
        if org is not None and org.creator_id == me.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Создатель не может выйти — удалите организацию",
            )
        await session.delete(row)
        await session.commit()
        return core.DetailResponse(detail="left_organization")

    @app.patch(
        "/api/organizations/{org_id}", response_model=OrganizationBadgeOut, tags=["organizations"]
    )
    async def update_organization(
        org_id: uuid.UUID, payload: OrganizationDraft, session: session_dep, me: current_user
    ) -> OrganizationBadgeOut:
        org = await load(session, org_id, lock=True)
        await require_owner(session, org, me)
        for field, value in payload.model_dump().items():
            setattr(org, field, value)
        await session.commit()
        return badge(org)

    @app.delete(
        "/api/organizations/{org_id}", response_model=core.DetailResponse, tags=["organizations"]
    )
    async def delete_organization(org_id: uuid.UUID, session: session_dep, me: current_user) -> Any:
        org = await load(session, org_id, lock=True)
        if org.creator_id != me.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Удалить организацию может только создатель",
            )
        await session.delete(org)
        await session.commit()
        return core.DetailResponse(detail="organization_deleted")

    @app.get(
        "/api/organizations/{org_id}/card",
        response_model=OrganizationCardOut,
        tags=["organizations"],
    )
    async def card(
        org_id: uuid.UUID, session: session_dep, me: current_user
    ) -> OrganizationCardOut:
        org = await load(session, org_id)
        creator = await session.get(user_model, org.creator_id)
        row = await membership_of(session, org.creator_id)
        members, _ = await counts(session, org.id)
        owner = (
            member_out(creator, row, org, me)
            if creator and row and row.organization_id == org.id
            else None
        )
        return OrganizationCardOut(organization=badge(org), owner=owner, members_count=members)

    @app.get(
        "/api/organizations/{org_id}/members",
        response_model=list[OrganizationMemberOut],
        tags=["organizations"],
    )
    async def members(
        org_id: uuid.UUID, session: session_dep, me: current_user
    ) -> list[OrganizationMemberOut]:
        org = await load(session, org_id)
        rows = (
            await session.execute(
                select(OrganizationMember, user_model)
                .join(user_model, user_model.id == OrganizationMember.user_id)
                .where(OrganizationMember.organization_id == org.id)
                .order_by(OrganizationMember.created_at)
            )
        ).all()
        out = [member_out(user, row, org, me) for row, user in rows]
        out.sort(key=lambda m: (not m.is_creator, not m.is_owner))
        return out

    @app.post(
        "/api/organizations/{org_id}/members",
        response_model=OrganizationMemberOut,
        tags=["organizations"],
    )
    async def add_member(
        org_id: uuid.UUID, payload: MemberAdd, session: session_dep, me: current_user
    ) -> OrganizationMemberOut:
        org = await load(session, org_id, lock=True)
        await require_owner(session, org, me)
        user = await core.resolve_user(session, payload.username)
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Пользователь не найден"
            )
        if await core._blocked_between(session, me.id, user.id):  # noqa: SLF001
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail=core.BLOCKED_ACTION_DETAIL
            )
        if await membership_of(session, user.id) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"@{user.username} уже состоит в организации",
            )
        total, _ = await counts(session, org.id)
        if total >= ORG_MEMBER_LIMIT:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"В организации может быть до {ORG_MEMBER_LIMIT} участников",
            )
        row = OrganizationMember(organization_id=org.id, user_id=user.id, role="member")
        session.add(row)
        await session.commit()
        return member_out(user, row, org, me)

    @app.delete(
        "/api/organizations/{org_id}/members/{user_id}",
        response_model=core.DetailResponse,
        tags=["organizations"],
    )
    async def remove_member(
        org_id: uuid.UUID, user_id: uuid.UUID, session: session_dep, me: current_user
    ) -> Any:
        org = await load(session, org_id, lock=True)
        await require_owner(session, org, me)
        row = await membership_of(session, user_id)
        if row is None or row.organization_id != org.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Участник не найден")
        if user_id == org.creator_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Создателя нельзя исключить"
            )
        if row.role == "owner" and org.creator_id != me.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="Владельца исключает только создатель"
            )
        await session.delete(row)
        await session.commit()
        return core.DetailResponse(detail="member_removed")

    @app.post(
        "/api/organizations/{org_id}/owners",
        response_model=OrganizationMemberOut,
        tags=["organizations"],
    )
    async def add_owner(
        org_id: uuid.UUID, payload: OwnerAdd, session: session_dep, me: current_user
    ) -> OrganizationMemberOut:
        org = await load(session, org_id, lock=True)
        if org.creator_id != me.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Совладельцев назначает только создатель",
            )
        wallet = await core._wallet_for_update(session, me.id)  # noqa: SLF001
        row = await membership_of(session, payload.user_id)
        if row is None or row.organization_id != org.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Совладельцем может стать только участник организации",
            )
        user = await session.get(user_model, payload.user_id)
        if row.role != "owner" and payload.user_id != org.creator_id:
            _, owners = await counts(session, org.id)
            if owners >= ORG_OWNER_LIMIT:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Не больше {ORG_OWNER_LIMIT} владельцев",
                )
            charge(
                session,
                wallet,
                ORG_OWNER_PRICE_STARS,
                "organization_owner",
                f"Совладелец «{org.name}»",
                org.id,
            )
            row.role = "owner"
            await session.commit()
        return member_out(user, row, org, me)

    @app.delete(
        "/api/organizations/{org_id}/owners/{user_id}",
        response_model=core.DetailResponse,
        tags=["organizations"],
    )
    async def remove_owner(
        org_id: uuid.UUID, user_id: uuid.UUID, session: session_dep, me: current_user
    ) -> Any:
        org = await load(session, org_id, lock=True)
        if me.id not in {org.creator_id, user_id}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Снять владельца может создатель или сам владелец",
            )
        if user_id == org.creator_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Создатель остаётся владельцем"
            )
        row = await membership_of(session, user_id)
        if row is None or row.organization_id != org.id or row.role != "owner":
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Владелец не найден")
        row.role = "member"
        await session.commit()
        return core.DetailResponse(detail="owner_removed")

    @app.get(
        "/api/users/{username}/organization",
        response_model=OrganizationBadgeOut | None,
        tags=["organizations"],
    )
    async def user_organization(username: str, session: session_dep, me: current_user) -> Any:
        del me
        user = await core.resolve_user(session, username)
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Пользователь не найден"
            )
        row = await membership_of(session, user.id)
        org = await session.get(Organization, row.organization_id) if row else None
        return badge(org) if org else None
