"""Shared config loading and day rules for the ML pipeline.

The JSON files in data/ are the single source for both this pipeline and the
web app. day_info mirrors lib/dayType.ts and slot_capacity mirrors lib/capacity.ts.
"""

import json
from datetime import date
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"

# Order matters: lib/model.ts builds its inputs in the same order.
FEATURES = ["dow", "hour", "weekend_pattern", "early_close", "temp_c", "rain_mm"]


def load_config() -> dict:
    return {
        name: json.loads((DATA_DIR / f"{name}.json").read_text(encoding="utf-8"))
        for name in ("schedule", "calendar", "climate", "lifeguards", "learnToSwim")
    }


def to_minutes(hhmm: str) -> int:
    hours, minutes = hhmm.split(":")
    return int(hours) * 60 + int(minutes)


def day_info(day: date, config: dict) -> dict:
    calendar = config["calendar"]
    ymd = day.isoformat()

    is_weekend = day.weekday() >= 5
    is_public_holiday = ymd in calendar["publicHolidays"]
    is_holiday = (
        is_public_holiday
        or ymd in calendar["teacherOnlyDays"]
        or any(start <= ymd <= end for start, end in calendar["schoolHolidays"])
    )
    # Holidays are as busy as a weekend, but only weekends and public holidays
    # change the opening hours. A school-holiday weekday keeps weekday hours.
    pattern = "weekend" if is_weekend or is_holiday else "weekday"
    hours_pattern = "weekend" if is_weekend or is_public_holiday else "weekday"
    schedule = config["schedule"][pattern]
    hours = config["schedule"][hours_pattern]

    normal_close = to_minutes(hours["close"])
    training_close = to_minutes(calendar["lifeguardClose"])
    early_close = ymd in calendar["lifeguardTraining"] and training_close < normal_close

    info = {
        "pattern": pattern,
        "closed": ymd in calendar["closedDates"],
        "open": to_minutes(hours["open"]),
        "close": training_close if early_close else normal_close,
        "early_close": early_close,
        "slots": slots_for_day(pattern, hours_pattern, config),
    }
    info["lessons"] = lessons_for(day, info, config)
    return info


def lessons_for(day: date, info: dict, config: dict) -> list:
    """Learn to Swim windows for the day, cut to opening hours."""
    if info["closed"]:
        return []
    windows = []
    for block in config["learnToSwim"]:
        if day.weekday() in block["days"]:
            start = max(to_minutes(block["start"]), info["open"])
            end = min(to_minutes(block["end"]), info["close"])
            if start < end:
                windows.append((start, end))
    return windows


def capacity_for_lifeguards(lifeguards: int, config: dict) -> int:
    table = config["lifeguards"]["capacityByLifeguards"]
    return table[min(max(lifeguards, 0), len(table) - 1)]


def slot_capacity(info: dict, start: int, end: int, config: dict) -> int:
    """Leisure-pool capacity for a slot: the lowest within it. Busy days use the weekend roster."""
    lifeguards = config["lifeguards"]
    roster = lifeguards["roster"][info["pattern"]]
    boundaries = [to_minutes(block[key]) for block in roster for key in ("start", "end")]
    boundaries += [minute for window in info["lessons"] for minute in window]
    moments = [start] + [minute for minute in boundaries if start < minute < end]

    def capacity_at(minute: int) -> int:
        block = next(
            (b for b in roster if to_minutes(b["start"]) <= minute < to_minutes(b["end"])),
            roster[0],
        )
        programmes_open = not any(s <= minute < e for s, e in info["lessons"])
        away = lifeguards["programmesPoolLifeguards"] if programmes_open else 0
        return capacity_for_lifeguards(block["expected"] - away, config)

    return min(capacity_at(minute) for minute in moments)


def slots_for_day(pattern: str, hours_pattern: str, config: dict) -> list:
    """The day's slots before any early close. Mirrors slotsForDay in lib/dayType.ts."""
    schedule = config["schedule"]
    if pattern == hours_pattern:
        return schedule[pattern]["slots"]

    # Weekend crowds on weekday hours: weekday slots fill the early morning and evening.
    weekend_open = to_minutes(schedule["weekend"]["open"])
    weekend_close = to_minutes(schedule["weekend"]["close"])
    weekday_slots = schedule["weekday"]["slots"]
    return (
        [slot for slot in weekday_slots if to_minutes(slot["start"]) < weekend_open]
        + schedule["weekend"]["slots"]
        + [slot for slot in weekday_slots if to_minutes(slot["start"]) >= weekend_close]
    )
