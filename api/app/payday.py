"""Daily coupon rewards and the Premium exchange terms."""

from datetime import UTC, date, datetime, time, timedelta

CLAIM_NAMESPACE = "payday"
DAILY_TICKETS = 1
MILESTONES = {3: 2, 7: 5, 14: 12, 30: 30}
PREMIUM_COST = 30
PREMIUM_DAYS = 7
CONSECUTIVE_DAYS = 1
PREMIUM_GRACE_GAP = 2


def claim_day(now: datetime) -> date:
    return now.astimezone(UTC).date()


def next_claim_at(today: date) -> datetime:
    return datetime.combine(today + timedelta(days=1), time.min, tzinfo=UTC)


def claim_key(today: date) -> str:
    return f"payday:{today.isoformat()}"
