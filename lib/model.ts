// Evaluates the gradient-boosted trees exported by ml/train.py.
// No Python runs in production: the model is a JSON file of trees.

import { dowOf } from "./time";
import type { DayInfo } from "./dayType";
import type { Weather } from "./weather";

export interface ModelTree {
  /** Per node. Leaves have left === -1. */
  feature: number[];
  threshold: number[];
  left: number[];
  right: number[];
  value: number[];
}

export interface ModelFile {
  version: 1;
  features: string[];
  baseScore: number;
  learningRate: number;
  trees: ModelTree[];
  metrics: { maeModel: number; maeStaffTable: number; holdoutRows: number };
}

// Order matters: it must match FEATURES in ml/common.py.
export const FEATURES: readonly string[] = ["dow", "hour", "weekend_pattern", "early_close", "temp_c", "rain_mm"];

function isNumberArray(value: unknown, length?: number): value is number[] {
  return (
    Array.isArray(value) &&
    (length === undefined || value.length === length) &&
    value.every((item) => typeof item === "number" && Number.isFinite(item))
  );
}

function isValidTree(value: unknown): value is ModelTree {
  if (typeof value !== "object" || value === null) return false;
  const tree = value as Record<string, unknown>;
  if (!isNumberArray(tree.feature) || tree.feature.length === 0) return false;
  const size = tree.feature.length;
  if (![tree.threshold, tree.left, tree.right, tree.value].every((array) => isNumberArray(array, size))) return false;

  const { feature, left, right } = tree as unknown as ModelTree;
  for (let node = 0; node < size; node++) {
    if (left[node] === -1) continue;
    // Children always come after their parent, so a walk cannot loop.
    const childrenOk = [left[node], right[node]].every((child) => Number.isInteger(child) && child > node && child < size);
    const featureOk = Number.isInteger(feature[node]) && feature[node] >= 0 && feature[node] < FEATURES.length;
    if (!childrenOk || !featureOk) return false;
  }
  return true;
}

/** Returns null unless the file has exactly the shape and feature order this code expects. */
export function parseModel(json: unknown): ModelFile | null {
  if (typeof json !== "object" || json === null) return null;
  const model = json as Record<string, unknown>;
  if (model.version !== 1) return null;
  if (!Array.isArray(model.features) || model.features.join() !== FEATURES.join()) return null;
  if (typeof model.baseScore !== "number" || !Number.isFinite(model.baseScore)) return null;
  if (typeof model.learningRate !== "number" || !Number.isFinite(model.learningRate)) return null;
  if (!Array.isArray(model.trees) || model.trees.length === 0 || !model.trees.every(isValidTree)) return null;
  return model as unknown as ModelFile;
}

/** Predicted wait in minutes, before clamping and rounding. */
export function predict(model: ModelFile, features: number[]): number {
  // scikit-learn compares inputs as 32-bit floats, so do the same or splits near a value like 28.8 go the other way.
  const inputs = features.map(Math.fround);
  let total = 0;
  for (const tree of model.trees) {
    let node = 0;
    while (tree.left[node] !== -1) {
      node = inputs[tree.feature[node]] <= tree.threshold[node] ? tree.left[node] : tree.right[node];
    }
    total += tree.value[node];
  }
  return model.baseScore + model.learningRate * total;
}

export function buildFeatures(day: DayInfo, slotStartMinutes: number, weather: Weather): number[] {
  return [
    dowOf(day.ymd),
    slotStartMinutes / 60,
    day.pattern === "weekend" ? 1 : 0,
    day.earlyClose ? 1 : 0,
    weather.tempC,
    weather.rainMm,
  ];
}
