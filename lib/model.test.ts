import { describe, expect, it } from "vitest";
import rawModel from "@/ml/model/model.json";
import samples from "@/ml/model/parity_samples.json";
import { getDayInfo } from "./dayType";
import peopleSamples from "@/ml/model/people_parity_samples.json";
import { loadModel, loadPeopleModel } from "./loadModel";
import { buildFeatures, FEATURES, parseModel, predict } from "./model";

describe("predict", () => {
  it("matches the Python predictions for every parity sample", () => {
    const model = loadModel();
    expect(model).not.toBeNull();
    // 50 hold-out rows plus rows that sit right on a split, where float32 and float64 comparisons differ.
    expect(samples.length).toBeGreaterThan(50);
    const mismatches = samples.filter(
      (sample) => Math.abs(predict(model!, sample.features) - sample.prediction) >= 0.01,
    );
    expect(mismatches).toEqual([]);
  });
});

describe("parseModel", () => {
  it("accepts the exported model", () => {
    expect(parseModel(rawModel)?.trees).toHaveLength(150);
  });
  it("rejects anything that is not a model", () => {
    expect(parseModel({})).toBeNull();
    expect(parseModel(null)).toBeNull();
    expect(parseModel("model")).toBeNull();
  });
  it("rejects a model trained with a different feature order", () => {
    expect(parseModel({ ...rawModel, features: [...rawModel.features].reverse() })).toBeNull();
  });
  it("rejects malformed trees", () => {
    expect(parseModel({ ...rawModel, trees: [{ feature: [0] }] })).toBeNull();
    expect(parseModel({ ...rawModel, trees: [] })).toBeNull();
  });
  it("rejects a tree whose child points outside the tree", () => {
    const tree = { feature: [0, -2, -2], threshold: [1, -2, -2], left: [1, -1, -1], right: [7, -1, -1], value: [0, 1, 2] };
    expect(parseModel({ ...rawModel, trees: [tree] })).toBeNull();
  });
});

describe("buildFeatures", () => {
  it("uses the same order as the training pipeline", () => {
    expect(FEATURES).toEqual(["dow", "hour", "weekend_pattern", "early_close", "temp_c", "rain_mm"]);
  });
  it("builds inputs for an early-close weekday", () => {
    expect(buildFeatures(getDayInfo("2026-10-15"), 330, { tempC: 14, rainMm: 0 })).toEqual([3, 5.5, 0, 1, 14, 0]);
  });
  it("builds inputs for a Saturday", () => {
    expect(buildFeatures(getDayInfo("2026-10-17"), 660, { tempC: 25, rainMm: 1.2 })).toEqual([5, 11, 1, 0, 25, 1.2]);
  });
});

describe("people model", () => {
  it("loads and matches the Python predictions for every parity sample", () => {
    const model = loadPeopleModel();
    expect(model).not.toBeNull();
    expect(peopleSamples.length).toBeGreaterThan(50);
    const mismatches = peopleSamples.filter(
      (sample) => Math.abs(predict(model!, sample.features) - sample.prediction) >= 0.01,
    );
    expect(mismatches).toEqual([]);
  });
});
