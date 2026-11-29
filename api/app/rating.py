"""
Account rating: how much a person has put into GRAM, as a level.

The rating is read off the Stars ledger, so it can never disagree with the wallet and needs no
bookkeeping of its own. The weights follow the familiar rules:

- **+100%** of Stars spent on gifts from the store (for oneself or for someone else) and on
  upgrading them — the purchases that create something new;
- **+20%** of Stars spent elsewhere: buying a gift, a username or a number on the market,
  Premium (for oneself or as a present) and paid creator subscriptions;
- **-85%** of the price of every gift the account sold on the market. Only the seller loses
  rating; whoever originally gave the gift keeps theirs.

A level is the band the points fall into. A negative total is its own state (level -1): the
profile shows it as a warning rather than a number, the way a seller who flips everything they
are given should read.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import and_, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import StarLedger

# Points needed to reach each level, in Stars of weighted spending. Level 0 is "nothing yet".
LEVEL_THRESHOLDS: tuple[int, ...] = (
    1,
    100,
    300,
    750,
    1_500,
    3_000,
    6_000,
    12_000,
    25_000,
    50_000,
    100_000,
    250_000,
    500_000,
    1_000_000,
)

FULL_WEIGHT = 1.0
PARTIAL_WEIGHT = 0.2
SALE_PENALTY = 0.85

# Spending that counts in full: a store gift (its model, not an existing item) and an upgrade.
_FULL = ("gift_upgrade", "gift_craft")
# Spending that counts at a fifth.
_PARTIAL = (
    "number_purchase",
    "username_purchase",
    "premium_purchase",
    "premium_gift",
    "subscription",
    "channel_promotion",
)


@dataclass(frozen=True)
class Rating:
    points: int
    level: int
    # Where the next level starts, and how far into the current band the points are (0..1).
    # Both are None at the top level and for a negative rating.
    next_level_at: int | None
    progress: float


def level_for(points: int) -> Rating:
    """The level a points total reaches, and the progress towards the next one."""
    if points < 0:
        return Rating(points=points, level=-1, next_level_at=0, progress=0.0)
    level = sum(1 for threshold in LEVEL_THRESHOLDS if points >= threshold)
    if level >= len(LEVEL_THRESHOLDS):
        return Rating(points=points, level=level, next_level_at=None, progress=1.0)
    floor = LEVEL_THRESHOLDS[level - 1] if level else 0
    ceiling = LEVEL_THRESHOLDS[level]
    progress = (points - floor) / (ceiling - floor) if ceiling > floor else 0.0
    return Rating(
        points=points,
        level=level,
        next_level_at=ceiling,
        progress=round(min(max(progress, 0.0), 1.0), 4),
    )


async def account_rating(session: AsyncSession, user_id: uuid.UUID) -> Rating:
    """One aggregate over the account's ledger rows; spending rows are negative amounts."""
    spent = -StarLedger.amount
    store_gift = and_(
        StarLedger.kind == "gift_purchase", StarLedger.entity_type == "gift_model"
    )
    market_gift = and_(StarLedger.kind == "gift_purchase", StarLedger.entity_type == "gift")
    row = (
        await session.execute(
            select(
                func.coalesce(
                    func.sum(
                        case(
                            (store_gift, spent),
                            (StarLedger.kind.in_(_FULL), spent),
                            else_=0,
                        )
                    ),
                    0,
                ),
                func.coalesce(
                    func.sum(
                        case(
                            (market_gift, spent),
                            (StarLedger.kind.in_(_PARTIAL), spent),
                            else_=0,
                        )
                    ),
                    0,
                ),
                func.coalesce(
                    func.sum(case((StarLedger.kind == "gift_sale", StarLedger.amount), else_=0)),
                    0,
                ),
            ).where(StarLedger.user_id == user_id)
        )
    ).one()
    full, partial, sold = (max(int(value or 0), 0) for value in row)
    points = round(full * FULL_WEIGHT + partial * PARTIAL_WEIGHT - sold * SALE_PENALTY)
    return level_for(points)
