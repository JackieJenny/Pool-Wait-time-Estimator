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
    is_holiday = (
        ymd in calendar["publicHolidays"]
        or ymd in calendar["teacherOnlyDays"]
        or any(start <= ymd <= end for start, end in calendar["schoolHolidays"])
    )
    pattern = "weekend" if is_weekend or is_holiday else "weekday"
    schedule = config["schedule"][pattern]

    normal_close = to_minutes(schedule["close"])
    training_close = to_minutes(calendar["lifeguardClose"])
    early_close = ymd in calendar["lifeguardTraining"] and training_close < normal_close

    return {
        "pattern": pattern,
        "closed": ymd in calendar["closedDates"],
        "open": to_minutes(schedule["open"]),
        "close": training_close if early_close else normal_close,
        "early_close": early_close,
        "capacity": schedule["capacity"],
        "slots": schedule["slots"],
    }
