"""Shared config loading and day rules for the ML pipeline.

The schedule, calendar and climate JSON files in data/ are the single source
for both this pipeline and the web app. day_info mirrors lib/dayType.ts.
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
        for name in ("schedule", "calendar", "climate")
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

    return {
        "pattern": pattern,
        "closed": ymd in calendar["closedDates"],
        "open": to_minutes(hours["open"]),
        "close": training_close if early_close else normal_close,
        "early_close": early_close,
        "capacity": schedule["capacity"],
        "slots": slots_for_day(pattern, hours_pattern, config),
    }


def slots_for_day(pattern: str, hours_pattern: str, config: dict) -> list:
    """The day's slots before any early close. Mirrors slotsForDay in lib/dayType.ts."""
    schedule = config["schedule"]

    def with_capacity(source: str, slots: list) -> list:
        # A slot can set its own capacity; otherwise it has its pattern's.
        return [{**slot, "capacity": slot.get("capacity", schedule[source]["capacity"])} for slot in slots]

    if pattern == hours_pattern:
        return with_capacity(pattern, schedule[pattern]["slots"])

    # Weekend crowds on weekday hours: weekday slots fill the early morning and evening.
    weekend_open = to_minutes(schedule["weekend"]["open"])
    weekend_close = to_minutes(schedule["weekend"]["close"])
    weekday_slots = schedule["weekday"]["slots"]
    return (
        with_capacity("weekday", [slot for slot in weekday_slots if to_minutes(slot["start"]) < weekend_open])
        + with_capacity("weekend", schedule["weekend"]["slots"])
        + with_capacity("weekday", [slot for slot in weekday_slots if to_minutes(slot["start"]) >= weekend_close])
    )
