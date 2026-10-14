import json
from datetime import date

import numpy as np
import pandas as pd
import pytest

from common import FEATURES, day_info, load_config, slot_capacity
from generate_data import generate
from train import train

COLUMNS = [
    "date", "dow", "hour", "weekend_pattern", "early_close",
    "temp_c", "rain_mm", "people", "staff_low", "staff_high", "capacity", "staff_wait", "wait_min",
]


@pytest.fixture(scope="module")
def full_data():
    return generate(start="2026-01-01", end="2027-12-31", seed=42)


@pytest.fixture(scope="module")
def trained(full_data, tmp_path_factory):
    out_dir = tmp_path_factory.mktemp("model")
    csv_path = out_dir / "observations.csv"
    full_data.to_csv(csv_path, index=False)
    train(csv_path, out_dir, n_estimators=10)
    return out_dir


def walk(model, features):
    # Same rule as lib/model.ts: inputs are compared as float32, like scikit-learn.
    features = np.asarray(features, dtype=np.float32)
    total = 0.0
    for tree in model["trees"]:
        node = 0
        while tree["left"][node] != -1:
            go_left = features[tree["feature"][node]] <= tree["threshold"][node]
            node = tree["left"][node] if go_left else tree["right"][node]
        total += tree["value"][node]
    return model["baseScore"] + model["learningRate"] * total


def test_day_info_matches_web_rules():
    config = load_config()
    weekday = day_info(date(2026, 10, 14), config)
    assert (weekday["pattern"], weekday["open"], weekday["close"], weekday["early_close"]) == ("weekday", 330, 1305, False)
    # School holidays: weekend crowds, weekday hours.
    holiday = day_info(date(2026, 10, 1), config)
    assert (holiday["pattern"], holiday["open"], holiday["close"]) == ("weekend", 330, 1305)
    assert [slot["start"] for slot in holiday["slots"]] == [
        "05:30", "07:00", "08:00", "09:00", "10:00", "11:00", "12:00", "13:00",
        "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00",
    ]
    assert holiday["slots"][6]["wait"] == 60 and holiday["slots"][13].get("adults") is True
    # School holidays use the weekend roster: 4 lifeguards, one in the Programmes pool unless lessons are on.
    assert slot_capacity(holiday, 420, 480, config) == 120
    assert slot_capacity(holiday, 960, 1020, config) == 150
    weekday = day_info(date(2026, 10, 14), config)
    assert [slot_capacity(weekday, s, e, config) for s, e in ((600, 660), (900, 960), (960, 1020))] == [80, 80, 120]
    assert slot_capacity(day_info(date(2026, 10, 17), config), 720, 780, config) == 120
    saturday = day_info(date(2026, 10, 17), config)
    assert (saturday["pattern"], saturday["open"]) == ("weekend", 480)
    labour_day = day_info(date(2026, 10, 26), config)
    assert (labour_day["pattern"], labour_day["open"], labour_day["close"]) == ("weekend", 480, 1125)
    assert len(labour_day["slots"]) == 11
    training = day_info(date(2026, 10, 15), config)
    assert (training["pattern"], training["close"], training["early_close"]) == ("weekday", 1140, True)
    # Training on a school-holiday Thursday still closes at 7pm, because holiday weekdays keep weekday hours.
    holiday_training = day_info(date(2026, 1, 15), config)
    assert (holiday_training["pattern"], holiday_training["close"], holiday_training["early_close"]) == ("weekend", 1140, True)


def test_generator_rows_are_valid():
    df = generate(start="2026-10-01", end="2026-10-31", seed=42)
    assert list(df.columns) == COLUMNS
    assert (df.wait_min >= 0).all() and (df.people >= 0).all()
    assert df[df.date == "2026-10-15"].hour.max() == 18.0  # slots after 7pm dropped
    assert df[df.date == "2026-10-17"].hour.min() == 8.0  # weekend opens at 8
    assert df[df.date == "2026-10-14"].hour.min() == 5.5  # weekday opens at 5:30
    assert len(df[df.date == "2026-10-14"]) == 16
    assert len(df[df.date == "2026-10-17"]) == 11
    holiday = df[df.date == "2026-10-01"]  # school-holiday Thursday: weekday hours
    assert (holiday.hour.min(), holiday.hour.max(), len(holiday)) == (5.5, 21.0, 16)
    assert set(holiday.weekend_pattern) == {1}
    assert set(df.weekend_pattern.unique()) == {0, 1}


def test_generator_is_reproducible():
    first = generate(start="2026-10-01", end="2026-10-14", seed=7)
    second = generate(start="2026-10-01", end="2026-10-14", seed=7)
    pd.testing.assert_frame_equal(first, second)


def test_weather_raises_weekend_waits(full_data):
    busy = full_data[(full_data.weekend_pattern == 1) & full_data.hour.between(11, 15)]
    hot = busy[busy.temp_c >= 25].wait_min
    mild = busy[busy.temp_c < 20].wait_min
    assert len(hot) > 30 and len(mild) > 30
    assert hot.mean() > mild.mean() * 1.1


def test_rain_raises_weekend_waits(full_data):
    busy = full_data[(full_data.weekend_pattern == 1) & full_data.hour.between(11, 15)]
    wet = busy[busy.rain_mm > 0.2].wait_min
    dry = busy[busy.rain_mm == 0].wait_min
    assert wet.mean() > dry.mean() * 1.1


def test_train_writes_valid_model(trained):
    model = json.loads((trained / "model.json").read_text())
    assert model["version"] == 1
    assert model["features"] == FEATURES
    assert model["trainedOn"] == "synthetic"
    assert model["learningRate"] == 0.08
    assert len(model["trees"]) == 10
    for tree in model["trees"]:
        sizes = {len(tree[key]) for key in ("feature", "threshold", "left", "right", "value")}
        assert len(sizes) == 1
    assert set(model["metrics"]) == {
        "maeModel", "maeStaffTable", "maeModelWaitSlots", "maeStaffTableWaitSlots", "holdoutRows",
    }
    assert model["metrics"]["holdoutRows"] > 0
    samples = json.loads((trained / "parity_samples.json").read_text())
    assert len(samples) >= 50
    assert all(len(sample["features"]) == 6 for sample in samples)


def test_parity_samples_sit_on_split_boundaries(trained):
    # sklearn compares inputs as float32. Samples right on a split are the ones
    # where a float64 walk would go the other way, so the export must include them.
    model = json.loads((trained / "model.json").read_text())
    samples = json.loads((trained / "parity_samples.json").read_text())
    temp_index = FEATURES.index("temp_c")
    thresholds = [
        threshold
        for tree in model["trees"]
        for feature, threshold in zip(tree["feature"], tree["threshold"])
        if feature == temp_index
    ]
    sample_temps = {sample["features"][temp_index] for sample in samples}
    assert thresholds
    for threshold in thresholds:
        assert round(threshold, 1) in sample_temps


def test_exported_trees_reproduce_sklearn(trained):
    model = json.loads((trained / "model.json").read_text())
    samples = json.loads((trained / "parity_samples.json").read_text())
    for sample in samples:
        assert walk(model, sample["features"]) == pytest.approx(sample["prediction"], abs=1e-6)


def test_generator_records_staff_range_and_capacity():
    df = generate(start="2026-10-01", end="2026-10-01", seed=42)  # school-holiday Thursday
    noon = df[df.hour == 12.0].iloc[0]
    assert (noon.staff_low, noon.staff_high, noon.capacity) == (140, 160, 120)
    assert df[df.hour == 16.0].iloc[0].capacity == 150
    assert (df.people <= df.capacity).all()


def test_train_writes_people_model(trained):
    model = json.loads((trained / "people_model.json").read_text())
    assert model["version"] == 1 and model["features"] == FEATURES
    assert model["target"] == "people"
    assert set(model["metrics"]) == {"maeModel", "maeStaffMidpoint", "holdoutRows"}
    assert len(model["trees"]) == 10
    samples = json.loads((trained / "people_parity_samples.json").read_text())
    assert len(samples) >= 50


def test_exported_people_trees_reproduce_sklearn(trained):
    model = json.loads((trained / "people_model.json").read_text())
    samples = json.loads((trained / "people_parity_samples.json").read_text())
    for sample in samples:
        assert walk(model, sample["features"]) == pytest.approx(sample["prediction"], abs=1e-6)


def write_records(path, count):
    rows = [{
        "date": f"2027-11-{(i % 28) + 1:02d}", "dow": 5, "hour": 14.0, "weekend_pattern": 1, "early_close": 0,
        "temp_c": 20.0, "rain_mm": 0.0, "staff_wait": 45, "wait_min": 120, "weight": 5, "source": "reception",
    } for i in range(count)]
    pd.DataFrame(rows).to_csv(path, index=False)
    return path


SATURDAY_2PM = [5, 14.0, 1, 0, 20.0, 0.0]


def test_train_learns_from_reception_records(trained, tmp_path):
    records = write_records(tmp_path / "records.csv", 30)
    result = train(trained / "observations.csv", tmp_path / "with_records", n_estimators=10, records_path=records)
    assert result["metrics"]["receptionRows"] == 30
    assert result["metrics"]["maeModelReception"] is not None
    assert result["metrics"]["maeStaffTableReception"] == 75.0

    before = json.loads((trained / "model.json").read_text())
    after = json.loads((tmp_path / "with_records" / "model.json").read_text())
    assert walk(after, SATURDAY_2PM) > walk(before, SATURDAY_2PM)


def test_train_skips_the_reception_hold_out_with_few_records(trained, tmp_path):
    records = write_records(tmp_path / "records.csv", 5)
    result = train(trained / "observations.csv", tmp_path / "few", n_estimators=10, records_path=records)
    assert result["metrics"]["receptionRows"] == 5
    assert result["metrics"]["maeModelReception"] is None


def test_reception_hold_out_ignores_silence_rows(trained, tmp_path):
    path = write_records(tmp_path / "records.csv", 30)
    silence = pd.DataFrame([{
        "date": "2027-11-30", "dow": 1, "hour": 9.0, "weekend_pattern": 0, "early_close": 0,
        "temp_c": 15.0, "rain_mm": 0.0, "staff_wait": 0, "wait_min": 0, "weight": 0.5, "source": "silence",
    }] * 20)
    pd.concat([pd.read_csv(path), silence]).to_csv(path, index=False)
    result = train(trained / "observations.csv", tmp_path / "silence", n_estimators=10, records_path=path)
    assert result["metrics"]["receptionRows"] == 30
    assert result["metrics"]["maeStaffTableReception"] == 75.0
