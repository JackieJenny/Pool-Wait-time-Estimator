import { describe, expect, it } from "vitest";
import type { Slot } from "@/data";
import { formatWait, getLiveOverride, resolveWait, roundWait, waitBand } from "./waitSources";

const slot: Slot = { start: "13:00", low: 100, high: 120, wait: 45, plus: true };

describe("roundWait", () => {
  it("rounds to the nearest 5 minutes and clamps to 0-180", () => {
    expect([2.4, 2.6, 47.4, 47.6, -3, 200].map(roundWait)).toEqual([0, 5, 45, 50, 0, 180]);
  });
});

describe("resolveWait", () => {
  it("uses the staff table when there is no model prediction", () => {
    expect(resolveWait({ slot, modelMinutes: null, live: null })).toEqual({ minutes: 45, source: "table", plus: true });
  });
  it("prefers the model over the staff table", () => {
    expect(resolveWait({ slot, modelMinutes: 52.1, live: null })).toEqual({ minutes: 50, source: "model", plus: false });
  });
  it("falls back to the staff table when the model gives no usable number", () => {
    expect(resolveWait({ slot, modelMinutes: NaN, live: null }).source).toBe("table");
    expect(resolveWait({ slot, modelMinutes: Infinity, live: null }).source).toBe("table");
  });
  it("clamps an out-of-range model prediction", () => {
    expect(resolveWait({ slot, modelMinutes: -12, live: null })).toEqual({ minutes: 0, source: "model", plus: false });
    expect(resolveWait({ slot, modelMinutes: 900, live: null })).toEqual({ minutes: 180, source: "model", plus: false });
  });
  it("prefers a live staff override over everything", () => {
    const live = { minutes: 20, underFifteen: false, updatedMs: 1000, untilMs: 2000 };
    expect(resolveWait({ slot, modelMinutes: 52.1, live })).toEqual({
      minutes: 20, source: "live", plus: false, underFifteen: false, updatedMs: 1000,
    });
  });
});

describe("getLiveOverride", () => {
  it("returns nothing until the staff admin exists", async () => {
    expect(await getLiveOverride()).toBeNull();
  });
});

describe("formatWait", () => {
  it("formats each kind of wait", () => {
    expect(formatWait({ minutes: 0, source: "model", plus: false })).toBe("No wait");
    expect(formatWait({ minutes: 5, source: "model", plus: false })).toBe("~5 min");
    expect(formatWait({ minutes: 45, source: "table", plus: true })).toBe("45+ min");
    expect(formatWait({ minutes: 60, source: "model", plus: false })).toBe("1 hr+");
    expect(formatWait({ minutes: 120, source: "table", plus: true })).toBe("1 hr+");
    expect(formatWait({ minutes: 10, source: "live", plus: false, underFifteen: true })).toBe("Under 15 min");
  });
});

describe("waitBand", () => {
  it("groups waits into none, short, medium and long", () => {
    expect([0, 5, 15, 20, 40, 45, 180].map(waitBand)).toEqual(["none", "short", "short", "medium", "medium", "long", "long"]);
  });
});
