import { describe, expect, it } from "vitest";
import { averageSpaces, roundOverride, type Round, type Spaces } from "./reception";

// 2026-10-17 in Auckland (NZDT, UTC+13). Only differences between times matter.
const at = (h: number, m: number) => Date.UTC(2026, 9, 17, h - 13, m);
const r = (h: number, m: number, spaces: Spaces, line: number): Round => ({ atMs: at(h, m), spaces, line });
const rounds = [r(14, 15, 10, 30), r(14, 30, 15, 28), r(14, 45, 5, 24)];

describe("averageSpaces", () => {
  it("averages the last three rounds", () => {
    expect(averageSpaces([r(14, 0, 25, 0), ...rounds])).toBe(10);
  });
});

describe("roundOverride", () => {
  it("counts whole release rounds, rounded up (spec example)", () => {
    expect(roundOverride(rounds, at(14, 45))!.minutes).toBe(45);
    expect(roundOverride(rounds, at(14, 55))!.minutes).toBe(35);
  });
  it("shows Under 15 when nobody is in line", () => {
    const override = roundOverride([r(14, 45, 10, 0)], at(14, 50))!;
    expect(override.underFifteen).toBe(true);
    expect(override.minutes).toBe(10);
  });
  it("is an hour plus when no spaces are being released", () => {
    expect(roundOverride([r(14, 45, 0, 5)], at(14, 45))!.minutes).toBeGreaterThanOrEqual(60);
  });
  it("never counts negative time once the next release is overdue", () => {
    expect(roundOverride([r(14, 45, 10, 24)], at(15, 5))!.minutes).toBe(30);
  });
  it("expires 30 minutes after the last round", () => {
    expect(roundOverride(rounds, at(15, 15) + 1)).toBeNull();
    expect(roundOverride([], at(15, 0))).toBeNull();
  });
  it("records when it was updated and until when it holds", () => {
    const override = roundOverride(rounds, at(14, 50))!;
    expect(override.updatedMs).toBe(at(14, 45));
    expect(override.untilMs).toBe(at(15, 15));
  });
});
