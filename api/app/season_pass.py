"""
Winter Pass — the season's terms in one place: dates, prices, tasks and the two reward tracks.

Everything that decides how generous the pass is lives here as data, so changing a price or a
reward is an edit to a table rather than to the code that pays it out.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from typing import Literal

from app import season_pass_tasks

COMMENT_MIN_CHARS = season_pass_tasks.COMMENT_MIN_CHARS
POST_MIN_CHARS = season_pass_tasks.POST_MIN_CHARS
TASKS = season_pass_tasks.TASKS

SEASON_KEY = os.getenv("GRAM_PASS_SEASON", "winter-2026")
SEASON_NUMBER = 1
SEASON_TITLE = "Зима"
SEASON_STARTS = datetime.fromisoformat(os.getenv("GRAM_PASS_STARTS", "2026-11-21T00:00:00+00:00"))
SEASON_ENDS = datetime.fromisoformat(os.getenv("GRAM_PASS_ENDS", "2027-01-10T00:00:00+00:00"))
SEASON_MAX_PASSES = int(os.getenv("GRAM_PASS_MAX", "200"))

LEVELS = 100
XP_PER_LEVEL = 200
BONUS_LEVELS = 15

# Prices in stars: GRAM sells everything for its own stars, which are bought for real money.
PRICES = {"full": 4900, "full_plus": 6900, "lite": 1900}


@dataclass(frozen=True)
class Reward:
    level: int
    kind: Literal["stars", "premium", "gift"]
    amount: int = 0
    gift: str | None = None
    tickets: int = 0


CosmeticSlot = Literal[
    "card_frame", "avatar_ring", "badge", "name_font", "name_effect", "name_plate"
]


@dataclass(frozen=True)
class Cosmetic:
    slot: CosmeticSlot
    slug: str
    title: str
    title_en: str

    @property
    def kind(self) -> Literal["frame", "badge", "name_style"]:
        if self.slot == "badge":
            return "badge"
        if self.slot in {"card_frame", "avatar_ring"}:
            return "frame"
        return "name_style"

    @property
    def entitlement(self) -> str:
        return f"{self.slot}:{self.slug}"


# Cosmetics supplement the level's existing Stars, Premium or gift reward.
# Level zero means the wardrobe item is available when the pass activates.
FULL_COSMETICS: dict[int, tuple[Cosmetic, ...]] = {
    0: (
        Cosmetic("badge", "pass-winter", "Зимний сезон", "Winter Season"),
        Cosmetic("name_effect", "shimmer", "Мерцание имени", "Shimmer name effect"),
    ),
    9: (Cosmetic("name_font", "comfortaa", "Шрифт Comfortaa", "Comfortaa font"),),
    15: (Cosmetic("card_frame", "winter", "Рамка «Зима»", "Winter frame"),),
    20: (Cosmetic("badge", "pass-mittens", "Тепло варежек", "Cozy Mittens"),),
    25: (Cosmetic("card_frame", "blueprint", "Рамка «Чертёж»", "Blueprint frame"),),
    27: (Cosmetic("name_effect", "glow", "Свечение имени", "Glow name effect"),),
    30: (Cosmetic("badge", "pass-snowdrift", "След на снегу", "Snow Trail"),),
    35: (Cosmetic("card_frame", "pixel", "Пиксельная рамка", "Pixel frame"),),
    40: (Cosmetic("badge", "pass-first-light", "Зимний рассвет", "Winter Dawn"),),
    41: (Cosmetic("name_font", "literata", "Шрифт Literata", "Literata font"),),
    45: (Cosmetic("card_frame", "circuit", "Рамка «Схема»", "Circuit frame"),),
    50: (Cosmetic("badge", "pass-fir", "Веточка ели", "Sprig of Fir"),),
    53: (Cosmetic("name_plate", "engraved", "Гравировка имени", "Engraved name"),),
    57: (Cosmetic("card_frame", "vine", "Рамка «Лоза»", "Vine frame"),),
    60: (Cosmetic("badge", "pass-midnight", "Зимняя полночь", "Winter Midnight"),),
    65: (Cosmetic("card_frame", "neon", "Неоновая рамка", "Neon frame"),),
    70: (Cosmetic("badge", "pass-north-star", "Полярная звезда", "North Star"),),
    74: (Cosmetic("name_effect", "gold", "Золотое имя", "Golden name effect"),),
    80: (Cosmetic("avatar_ring", "double", "Двойная рамка аватара", "Double avatar ring"),),
    85: (Cosmetic("badge", "pass-long-night", "Долгая ночь", "The Long Night"),),
    95: (Cosmetic("name_effect", "neon", "Неоновое имя", "Neon name effect"),),
    100: (
        Cosmetic("card_frame", "gold", "Золотая рамка", "Gold frame"),
        Cosmetic("badge", "pass-aurora", "Северное сияние", "Northern Lights"),
    ),
}
LITE_COSMETICS: dict[int, tuple[Cosmetic, ...]] = {
    5: (Cosmetic("badge", "pass-frostflake", "Морозная снежинка", "Frostflake"),),
    25: (Cosmetic("name_font", "caveat", "Шрифт Caveat", "Caveat font"),),
    50: (Cosmetic("card_frame", "frost", "Рамка «Иней»", "Frost frame"),),
    75: (Cosmetic("badge", "pass-solstice", "Солнцестояние", "Solstice"),),
    100: (Cosmetic("avatar_ring", "laurel", "Лавровая рамка аватара", "Laurel avatar ring"),),
}
COSMETICS = {"full": FULL_COSMETICS, "lite": LITE_COSMETICS}
STYLE_SLOTS = {"card_frame", "avatar_ring", "name_font", "name_effect", "name_plate"}


def cosmetic_key(track: str, level: int, cosmetic: Cosmetic) -> str:
    return f"cosmetic:{track}:{level}:{cosmetic.entitlement}"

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
FULL_TICKET_MILESTONES = {10, 20, 30, 40, 50, 60, 70, 100}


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
    return tuple(
        replace(reward, tickets=10 if reward.level in FULL_TICKET_MILESTONES else 2)
        for reward in rewards
    )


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
