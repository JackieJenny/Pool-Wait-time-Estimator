"""Generate synthetic pool observations from the staff schedule.

This is NOT real attendance data. It samples around the staff estimates in
data/schedule.json and adds day-to-day noise and a weather effect. The weather
effect sizes are assumptions, to be replaced by real logged data.

Usage: python ml/generate_data.py
"""

import math
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

from common import day_info, load_config, slot_capacity, to_minutes

OUTPUT = Path(__file__).resolve().parent / "data" / "synthetic_observations.csv"

# Assumed weather effects (fraction added to the wait).
HEAT_THRESHOLD_C = 22
HEAT_CAP_C = 8
WEEKEND_HEAT_PER_DEGREE = 0.06
WEEKEND_RAIN = 0.25
WEEKDAY_HEAT_PER_DEGREE = 0.01
WEEKDAY_RAIN = 0.05
RAIN_THRESHOLD_MM = 0.2


def diurnal_offset(hour: float) -> float:
    """Degrees above or below the daily mean; warmest at 3pm."""
    return 4 * math.cos((hour - 15) / 24 * 2 * math.pi)


def generate(start: str, end: str, seed: int) -> pd.DataFrame:
    config = load_config()
    climate = config["climate"]
    rng = np.random.default_rng(seed)
    rows = []

    day = date.fromisoformat(start)
    last = date.fromisoformat(end)
    while day <= last:
        info = day_info(day, config)
        month = day.month - 1
        daily_temp = climate["monthlyMeanTempC"][month] + rng.normal(0, 2.5)
        rainy_day = rng.random() < climate["monthlyRainDayProb"][month]
        day_factor = rng.lognormal(0, 0.2)
        weekend = info["pattern"] == "weekend"

        open_slots = [slot for slot in info["slots"] if to_minutes(slot["start"]) < info["close"]]
        for index, slot in enumerate(open_slots):
            if info["closed"]:
                break
            start_minutes = to_minutes(slot["start"])
            end_minutes = to_minutes(open_slots[index + 1]["start"]) if index + 1 < len(open_slots) else info["close"]
            capacity = slot_capacity(info, start_minutes, end_minutes, config)
            hour = start_minutes / 60

            temp_c = round(daily_temp + diurnal_offset(hour), 1)
            raining = rainy_day and rng.random() < 0.5
            rain_mm = round(rng.exponential(1.0), 1) if raining else 0.0

            heat = min(max(temp_c - HEAT_THRESHOLD_C, 0), HEAT_CAP_C)
            wet = 1 if rain_mm > RAIN_THRESHOLD_MM else 0
            if weekend:
                multiplier = 1 + WEEKEND_HEAT_PER_DEGREE * heat + WEEKEND_RAIN * wet
            else:
                multiplier = 1 + WEEKDAY_HEAT_PER_DEGREE * heat + WEEKDAY_RAIN * wet

            # "45min+" in the staff notes means the true average sits above the figure.
            base = slot["wait"] * (1.15 if slot.get("plus") else 1)
            wait = (base * multiplier + (multiplier - 1) * 10) * day_factor + rng.normal(0, 3 + 0.1 * base)
            people = rng.uniform(slot["low"], slot["high"]) * (1 + 0.5 * (multiplier - 1))

            rows.append({
                "date": day.isoformat(),
                "dow": day.weekday(),
                "hour": hour,
                "weekend_pattern": int(weekend),
                "early_close": int(info["early_close"]),
                "temp_c": temp_c,
                "rain_mm": rain_mm,
                # Lifeguards call capacity, so the pool never holds more than it.
                "people": int(round(min(max(people, 0), capacity))),
                "staff_low": slot["low"],
                "staff_high": slot["high"],
                "capacity": capacity,
                "staff_wait": slot["wait"],
                "wait_min": round(max(wait, 0.0), 1),
            })
        day += timedelta(days=1)

    return pd.DataFrame(rows)


if __name__ == "__main__":
    frame = generate(start="2026-01-01", end="2027-12-31", seed=42)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    frame.to_csv(OUTPUT, index=False, lineterminator="\n")
    print(f"Wrote {len(frame)} rows to {OUTPUT}")
