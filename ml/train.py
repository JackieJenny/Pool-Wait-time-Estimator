"""Train the wait-time and people-count models and export them as JSON for the web app.

The web app evaluates the exported trees itself (lib/model.ts), so no Python
runs in production.

Usage: python ml/train.py [--records reception-records.csv]

The records file is the CSV downloaded from /admin/export. Its rows join the
synthetic data with their own weights, so real readings count for more.
"""

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.metrics import mean_absolute_error

from common import FEATURES

ML_DIR = Path(__file__).resolve().parent
CSV_PATH = ML_DIR / "data" / "synthetic_observations.csv"
MODEL_DIR = ML_DIR / "model"

TARGET = "wait_min"
PEOPLE_TARGET = "people"
HOLDOUT_FROM = "2027-10-01"
LEARNING_RATE = 0.08
PARITY_SAMPLES = 50
# Reception records: the latest share is held back to check the model against real readings.
RECEPTION_HOLDOUT_SHARE = 0.2
MIN_RECEPTION_ROWS_FOR_HOLDOUT = 10


def export_tree(estimator) -> dict:
    tree = estimator.tree_
    return {
        "feature": [int(f) for f in tree.feature],
        "threshold": [float(t) for t in tree.threshold],
        "left": [int(c) for c in tree.children_left],
        "right": [int(c) for c in tree.children_right],
        "value": [float(v) for v in tree.value[:, 0, 0]],
    }


def boundary_rows(model) -> np.ndarray:
    """Inputs whose temperature or rain sits right on a split.

    sklearn compares inputs as float32, so these are the inputs where a walk
    that compares float64 values would take the other branch. Including them
    in the parity samples makes the web app's tests catch that.
    """
    temp_index, rain_index = FEATURES.index("temp_c"), FEATURES.index("rain_mm")
    values = {temp_index: set(), rain_index: set()}
    for stage in model.estimators_:
        tree = stage[0].tree_
        for feature, threshold in zip(tree.feature, tree.threshold):
            if feature in values:
                centre = round(float(threshold), 1)
                values[feature].update(round(centre + step, 1) for step in (-0.1, 0.0, 0.1))

    # A busy weekend day at three times, so most branches of the trees are reached.
    bases = [[5.0, hour, 1.0, 0.0, 20.0, 0.0] for hour in (9.0, 12.0, 15.0)]
    rows = []
    for index in (temp_index, rain_index):
        for value in sorted(values[index]):
            if value < 0:
                continue
            for base in bases:
                row = list(base)
                row[index] = value
                rows.append(row)
    return np.array(rows, dtype=float).reshape(-1, len(FEATURES))


def fit(train_rows: pd.DataFrame, target: str, n_estimators: int) -> GradientBoostingRegressor:
    model = GradientBoostingRegressor(
        n_estimators=n_estimators, max_depth=3, learning_rate=LEARNING_RATE, random_state=42
    )
    weights = train_rows["weight"].to_numpy() if "weight" in train_rows else None
    model.fit(train_rows[FEATURES].to_numpy(), train_rows[target].to_numpy(), sample_weight=weights)
    return model


def split_records(records: pd.DataFrame):
    """Training rows and the reception hold-out.

    Only reception's own readings are held out, by whole days (the latest 20%), so
    a day never sits on both sides. Quiet "silence" rows always train: the model
    already predicts 0 there, so testing on them would flatter it.
    Returns (training rows, hold-out rows or None, number of reception rows).
    """
    is_reception = records["source"] == "reception" if "source" in records else pd.Series(True, index=records.index)
    reception, silence = records[is_reception], records[~is_reception]
    if len(reception) < MIN_RECEPTION_ROWS_FOR_HOLDOUT:
        return records, None, len(reception)
    dates = sorted(reception["date"].unique())
    held_dates = set(dates[-max(1, int(round(len(dates) * RECEPTION_HOLDOUT_SHARE))):])
    held = reception["date"].isin(held_dates)
    return pd.concat([reception[~held], silence]), reception[held], len(reception)


def export(model: GradientBoostingRegressor, metrics: dict, target: str) -> dict:
    return {
        "version": 1,
        "features": FEATURES,
        "target": target,
        "baseScore": float(model.init_.constant_[0][0]),
        "learningRate": LEARNING_RATE,
        "trainedOn": "synthetic",
        "metrics": metrics,
        "trees": [export_tree(stage[0]) for stage in model.estimators_],
    }


def parity_samples(model: GradientBoostingRegressor, holdout_rows: pd.DataFrame) -> list:
    samples = holdout_rows.sample(n=PARITY_SAMPLES, random_state=42)
    sample_features = np.vstack([samples[FEATURES].to_numpy(), boundary_rows(model)])
    return [
        {"features": [float(x) for x in features], "prediction": float(prediction)}
        for features, prediction in zip(sample_features, model.predict(sample_features))
    ]


def write_json(path: Path, data, indent=None) -> None:
    path.write_text(json.dumps(data, indent=indent), encoding="utf-8", newline="\n")


def train(csv_path, out_dir, n_estimators: int = 150, records_path=None) -> dict:
    frame = pd.read_csv(csv_path)
    holdout_mask = frame["date"] >= HOLDOUT_FROM
    train_rows, holdout_rows = frame[~holdout_mask], frame[holdout_mask]
    records = pd.read_csv(records_path) if records_path else None
    record_holdout = None
    if records is not None:
        record_train, record_holdout, reception_rows = split_records(records)
        synthetic = train_rows.assign(weight=1.0)
        wait_rows = pd.concat([synthetic, record_train[FEATURES + [TARGET, "weight"]]], ignore_index=True)
    else:
        wait_rows = train_rows
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    def mae(target: str, predictions, mask=slice(None)) -> float:
        actual = holdout_rows[target].to_numpy()[mask]
        return round(float(mean_absolute_error(actual, np.asarray(predictions)[mask])), 3)

    # Wait model, with any reception records alongside the synthetic rows.
    model = fit(wait_rows, TARGET, n_estimators)
    holdout_predictions = model.predict(holdout_rows[FEATURES].to_numpy())
    # Most slots have no wait, where the staff table's 0 is hard to beat.
    # The slots staff expect a wait in are where a model can add something.
    wait_slots = (holdout_rows["staff_wait"] > 0).to_numpy()
    metrics = {
        "maeModel": mae(TARGET, holdout_predictions),
        "maeStaffTable": mae(TARGET, holdout_rows["staff_wait"]),
        "maeModelWaitSlots": mae(TARGET, holdout_predictions, wait_slots),
        "maeStaffTableWaitSlots": mae(TARGET, holdout_rows["staff_wait"], wait_slots),
        "holdoutRows": int(len(holdout_rows)),
    }
    if records is not None:
        # How the model and the staff table do against reception's real readings it did not train on.
        def reception_mae(predictions):
            return round(float(mean_absolute_error(record_holdout[TARGET], predictions)), 3)

        metrics["receptionRows"] = int(reception_rows)
        metrics["maeModelReception"] = (
            reception_mae(model.predict(record_holdout[FEATURES].to_numpy())) if record_holdout is not None else None
        )
        metrics["maeStaffTableReception"] = (
            reception_mae(record_holdout["staff_wait"]) if record_holdout is not None else None
        )
    exported = export(model, metrics, TARGET)
    write_json(out_dir / "model.json", exported)
    write_json(out_dir / "parity_samples.json", parity_samples(model, holdout_rows), indent=1)

    # People-count model, for the staff view. Baseline: the middle of the staff range,
    # capped at capacity like the staff view's "typical" figure.
    people_model = fit(train_rows, PEOPLE_TARGET, n_estimators)
    capped_low = holdout_rows[["staff_low", "capacity"]].min(axis=1)
    capped_high = holdout_rows[["staff_high", "capacity"]].min(axis=1)
    staff_midpoint = (capped_low + capped_high) / 2
    people_exported = export(people_model, {
        "maeModel": mae(PEOPLE_TARGET, people_model.predict(holdout_rows[FEATURES].to_numpy())),
        "maeStaffMidpoint": mae(PEOPLE_TARGET, staff_midpoint),
        "holdoutRows": int(len(holdout_rows)),
    }, PEOPLE_TARGET)
    write_json(out_dir / "people_model.json", people_exported)
    write_json(out_dir / "people_parity_samples.json", parity_samples(people_model, holdout_rows), indent=1)

    exported["peopleMetrics"] = people_exported["metrics"]
    return exported


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--records", help="reception records CSV from /admin/export")
    args = parser.parse_args()
    result = train(CSV_PATH, MODEL_DIR, records_path=args.records)
    metrics = result["metrics"]
    print(f"Hold-out rows:         {metrics['holdoutRows']}")
    print(f"MAE, model:            {metrics['maeModel']} min  (slots with a wait: {metrics['maeModelWaitSlots']})")
    print(f"MAE, staff table only: {metrics['maeStaffTable']} min  (slots with a wait: {metrics['maeStaffTableWaitSlots']})")
    if "receptionRows" in metrics:
        print(f"Reception rows:        {metrics['receptionRows']}")
        if metrics["maeModelReception"] is None:
            print("  Too few to hold any back; trained on all of them.")
        else:
            print(f"  MAE vs reception, model: {metrics['maeModelReception']} min  "
                  f"(staff table: {metrics['maeStaffTableReception']})")
    people = result["peopleMetrics"]
    print(f"People MAE, model:          {people['maeModel']}  (staff range midpoint: {people['maeStaffMidpoint']})")
    print(f"Wrote {len(result['trees'])} trees each to model.json and people_model.json in {MODEL_DIR}")
