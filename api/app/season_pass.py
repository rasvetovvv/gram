"""
Winter Pass — the season's terms in one place: dates, prices, tasks and the two reward tracks.

Everything that decides how generous the pass is lives here as data, so changing a price or a
reward is an edit to a table rather than to the code that pays it out.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import UTC, datetime

SEASON_KEY = os.getenv("GRAM_PASS_SEASON", "winter-2026")
SEASON_NUMBER = 1
SEASON_TITLE = "Зима"
SEASON_STARTS = datetime.fromisoformat(os.getenv("GRAM_PASS_STARTS", "2026-11-21T00:00:00+00:00"))
SEASON_ENDS = datetime.fromisoformat(os.getenv("GRAM_PASS_ENDS", "2027-01-10T00:00:00+00:00"))
SEASON_MAX_PASSES = int(os.getenv("GRAM_PASS_MAX", "200"))

LEVELS = 100
XP_PER_LEVEL = 200
BONUS_LEVELS = 15
# A comment or a post this short does not count towards a task.
COMMENT_MIN_CHARS = 12
POST_MIN_CHARS = 20

# Prices in stars: GRAM sells everything for its own stars, which are bought for real money.
PRICES = {"full": 4900, "full_plus": 6900, "lite": 1900}


@dataclass(frozen=True)
class Reward:
    level: int
    kind: str  # stars, premium, gift
    amount: int = 0
    gift: str | None = None


@dataclass(frozen=True)
class Task:
    key: str
    period: str  # day or week
    action: str  # visit, message, comment, like, post, follow
    target: int
    xp: int
    title: str
    hint: str


TASKS: tuple[Task, ...] = (
    Task("visit", "day", "visit", 1, 40, "Зайти в GRAM", ""),
    Task("message", "day", "message", 1, 20, "Отправить сообщение", "в личке и группах"),
    Task(
        "comments-2",
        "day",
        "comment",
        2,
        50,
        "Оставить 2 комментария",
        "под чужими постами, от 12 символов; под каждым постом — один раз",
    ),
    Task("likes-2", "day", "like", 2, 25, "Поставить 2 лайка", "чужим постам, каждому один раз"),
    Task(
        "post",
        "day",
        "post",
        1,
        60,
        "Опубликовать пост",
        "от 20 символов или с фото/видео",
    ),
    Task("follows-2", "day", "follow", 2, 55, "Подписаться на 2 человек", "новые подписки"),
    Task("likes-30", "week", "like", 30, 90, "Поставить 30 лайков", "чужим постам за неделю"),
    Task("messages-60", "week", "message", 60, 95, "Отправить 60 сообщений", "за неделю"),
    Task("posts-3", "week", "post", 3, 120, "Опубликовать 3 поста", "за неделю"),
    Task(
        "comments-10",
        "week",
        "comment",
        10,
        100,
        "Оставить 10 комментариев",
        "под чужими постами за неделю",
    ),
)

# The nine winter gifts of the full pass, at the reference's levels.
FULL_GIFTS = {
    10: "ginger-cookie",
    20: "holiday-drink",
    35: "jingle-bells",
    50: "snow-globe",
    57: "sleigh-bell",
    65: "candy-cane",
    75: "snow-mittens",
    80: "xmas-stocking",
    90: "winter-wreath",
}
FULL_PREMIUM = {15: 3, 40: 7, 60: 14, 85: 21}
FULL_MILESTONES = {25: 800, 45: 1500, 70: 2000, 99: 3000, 100: 3000}


def _full_track() -> tuple[Reward, ...]:
    rewards = []
    for level in range(1, LEVELS + 1):
        if level in FULL_GIFTS:
            rewards.append(Reward(level, "gift", gift=FULL_GIFTS[level]))
        elif level in FULL_PREMIUM:
            rewards.append(Reward(level, "premium", FULL_PREMIUM[level]))
        elif level in FULL_MILESTONES:
            rewards.append(Reward(level, "stars", FULL_MILESTONES[level]))
        else:
            # Every other level pays stars, rising through the season from 50 to 250.
            rewards.append(Reward(level, "stars", 50 + (level // 5) * 10))
    return tuple(rewards)


LITE_TRACK: tuple[Reward, ...] = (
    Reward(5, "stars", 150),
    Reward(10, "gift", gift="santa-hat"),
    Reward(15, "stars", 200),
    Reward(20, "premium", 3),
    Reward(25, "stars", 300),
    Reward(30, "premium", 5),
    Reward(35, "stars", 300),
    Reward(40, "stars", 400),
    Reward(45, "gift", gift="snow-globe"),
    Reward(50, "stars", 500),
    Reward(55, "stars", 400),
    Reward(60, "premium", 4),
    Reward(65, "stars", 400),
    Reward(70, "stars", 500),
    Reward(75, "premium", 7),
    Reward(80, "stars", 500),
    Reward(85, "stars", 500),
    Reward(90, "stars", 600),
    Reward(95, "stars", 600),
    Reward(100, "stars", 1000),
)
FULL_TRACK = _full_track()


def season_open(now: datetime) -> bool:
    return SEASON_STARTS <= now.astimezone(UTC) < SEASON_ENDS


def level_for(xp: int, bonus: int = 0) -> int:
    return min(LEVELS, xp // XP_PER_LEVEL + bonus)
