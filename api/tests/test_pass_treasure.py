from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from test_api import login_demo

from app import season_pass as winter
from app import season_pass_treasure as treasure
from app.main import utcnow
from app.models import SeasonPass, User


async def test_daily_treasure_requires_pass_and_awards_xp_once(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    starts = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    monkeypatch.setattr(winter, "SEASON_STARTS", starts)
    monkeypatch.setattr(winter, "SEASON_ENDS", starts + timedelta(days=50))
    await login_demo(client)

    public = (await client.get("/api/pass")).json()
    assert len(public["treasures"]) == 1
    daily = public["treasures"][0]
    assert (daily["day"], daily["xp"], daily["is_today"], daily["solved"]) == (1, 100, True, False)
    assert daily["available_on"] == starts.date().isoformat()
    assert set(daily) == {
        "day",
        "available_on",
        "question",
        "question_en",
        "xp",
        "solved",
        "is_today",
    }
    assert (
        await client.post("/api/pass/treasure", json={"day": 1, "answer": "лента"})
    ).status_code == 403

    me = (await db_session.scalars(select(User).where(User.username == "leon"))).one()
    db_session.add(SeasonPass(user_id=me.id, season=winter.SEASON_KEY, track="lite"))
    await db_session.commit()

    baseline = (await client.get("/api/pass")).json()["xp"]
    wrong = await client.post("/api/pass/treasure", json={"day": 1, "answer": "кошелёк"})
    assert wrong.status_code == 422
    future = await client.post("/api/pass/treasure", json={"day": 2, "answer": "звезды"})
    assert future.status_code == 409
    assert (await client.get("/api/pass")).json()["xp"] == baseline

    solved = await client.post("/api/pass/treasure", json={"day": 1, "answer": "  ЛеНтА!  "})
    assert solved.status_code == 200, solved.text
    assert solved.json()["treasures"][0]["solved"] is True
    assert solved.json()["xp"] == baseline + 100
    repeat = await client.post("/api/pass/treasure", json={"day": 1, "answer": "feed"})
    assert repeat.json()["xp"] == solved.json()["xp"]


def test_treasure_schedule_respects_exact_season_boundaries() -> None:
    starts = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    ends = starts + timedelta(days=50)
    assert treasure.released_days(starts, ends, starts - timedelta(seconds=1)) == 0
    assert treasure.released_days(starts, ends, starts + timedelta(days=1)) == 2
    assert treasure.released_days(starts, ends, ends + timedelta(days=1)) == 50
    assert treasure.xp_for(2) == 50
    assert len({treasure.question_for(day)[0] for day in range(1, 51)}) == 50
