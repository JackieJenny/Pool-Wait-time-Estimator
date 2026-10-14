import { describe, expect, it } from "vitest";
import {
  applyAction, averageSpaces, confirmation, describeEntry, INITIAL_STATE, todaysEntries, liveOverride, parseAction, roundOverride, suggestedLine,
  type ReceptionState, type Round, type Spaces,
} from "./reception";
import type { ReceptionRecord } from "./store";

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
  it("is not Under 15 when no spaces are being released, even with nobody waiting", () => {
    const override = roundOverride([r(14, 15, 0, 0), r(14, 30, 0, 0), r(14, 45, 0, 0)], at(14, 45))!;
    expect(override.underFifteen).toBe(false);
    expect(override.minutes).toBeGreaterThanOrEqual(60);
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

describe("reception actions", () => {
  const slotEnd = at(15, 0);
  const apply = (state: ReceptionState, action: Parameters<typeof applyAction>[1], nowMs: number) =>
    applyAction(state, action, nowMs, slotEnd)!;

  it("runs a queue from start to end", () => {
    const started = apply(INITIAL_STATE, { kind: "start" }, at(14, 30));
    expect(liveOverride(started, at(14, 31))).toBeNull();
    const round = apply(started, { kind: "round", spaces: 10, line: 24 }, at(14, 45));
    expect(liveOverride(round, at(14, 45))!.minutes).toBe(45);
    const ended = apply(round, { kind: "end" }, at(14, 50));
    expect(ended.mode).toBe("normal");
    expect(liveOverride(ended, at(14, 55))).toMatchObject({ minutes: 0, underFifteen: false, updatedMs: at(14, 50) });
    expect(liveOverride(ended, slotEnd + 1)).toBeNull();
  });
  it("only allows each action in its mode", () => {
    expect(applyAction(INITIAL_STATE, { kind: "round", spaces: 10, line: 5 }, at(14, 0), slotEnd)).toBeNull();
    expect(applyAction(INITIAL_STATE, { kind: "end" }, at(14, 0), slotEnd)).toBeNull();
    const started = apply(INITIAL_STATE, { kind: "start" }, at(14, 0));
    expect(applyAction(started, { kind: "clear" }, at(14, 5), slotEnd)).toBeNull();
    expect(applyAction(started, { kind: "confirm" }, at(14, 5), slotEnd)).toBeNull();
    expect(applyAction(started, { kind: "start" }, at(14, 5), slotEnd)).toBeNull();
  });
  it("keeps only the last three rounds", () => {
    let state = apply(INITIAL_STATE, { kind: "start" }, at(13, 0));
    for (const m of [0, 15, 30, 45]) state = apply(state, { kind: "round", spaces: 10, line: 20 }, at(14, m));
    expect(state.rounds.map((round) => round.atMs)).toEqual([at(14, 15), at(14, 30), at(14, 45)]);
  });
  it("shows no wait after a clear until the slot ends", () => {
    const cleared = apply(INITIAL_STATE, { kind: "clear" }, at(14, 10));
    expect(liveOverride(cleared, at(14, 59))!.minutes).toBe(0);
    expect(liveOverride(cleared, slotEnd)).toBeNull();
  });
  it("records a confirm without changing the website", () => {
    expect(liveOverride(apply(INITIAL_STATE, { kind: "confirm" }, at(14, 10)), at(14, 11))).toBeNull();
  });
});

describe("parseAction", () => {
  it("accepts form strings for a round", () => {
    expect(parseAction({ kind: "round", spaces: "10", line: "24" })).toEqual({ kind: "round", spaces: 10, line: 24 });
    expect(parseAction({ kind: "clear" })).toEqual({ kind: "clear" });
  });
  it("rejects anything else", () => {
    for (const bad of [
      { kind: "round", spaces: 7, line: 5 },
      { kind: "round", spaces: 10, line: -3 },
      { kind: "round", spaces: 10, line: "abc" },
      { kind: "round", spaces: 10, line: 2.5 },
      { kind: "round", spaces: 10, line: 301 },
      { kind: "round", spaces: "", line: 5 },
      { kind: "hack" },
      {},
    ]) {
      expect(parseAction(bad)).toBeNull();
    }
  });
});

describe("suggestedLine", () => {
  it("is the last count minus the spaces just released, never below 0", () => {
    const state: ReceptionState = { ...INITIAL_STATE, mode: "rounds", rounds: [r(14, 30, 10, 34)] };
    expect(suggestedLine(state, 10)).toBe(24);
    expect(suggestedLine(state, 25)).toBe(9);
    expect(suggestedLine({ ...state, rounds: [r(14, 30, 10, 4)] }, 10)).toBe(0);
    expect(suggestedLine(INITIAL_STATE, 10)).toBe(0);
  });
});

describe("confirmation", () => {
  const slotEnd = at(15, 0);
  const confirmed = applyAction(INITIAL_STATE, { kind: "confirm" }, at(14, 40), slotEnd)!;

  it("records when reception said the website was right", () => {
    expect(confirmed.confirmedAtMs).toBe(at(14, 40));
  });
  it("shows as confirmed, with how long ago, until the hour is over", () => {
    expect(confirmation(confirmed, at(14, 0), at(14, 43))).toEqual({ confirmedAtMs: at(14, 40), minutesAgo: 3 });
    expect(confirmation(confirmed, at(15, 0), at(15, 1))).toBeNull();
  });
  it("is not confirmed before anyone taps it, or once the website's wait is changed", () => {
    expect(confirmation(INITIAL_STATE, at(14, 0), at(14, 43))).toBeNull();
    const cleared = applyAction(confirmed, { kind: "clear" }, at(14, 45), slotEnd)!;
    expect(confirmation(cleared, at(14, 0), at(14, 46))).toBeNull();
    const started = applyAction(confirmed, { kind: "start" }, at(14, 45), slotEnd)!;
    expect(started.confirmedAtMs).toBeNull();
  });
  it("copes with a state saved before confirmations were kept", () => {
    const old = { mode: "normal", rounds: [], clearedAtMs: null, clearedUntilMs: null } as unknown as ReceptionState;
    expect(confirmation(old, at(14, 0), at(14, 43))).toBeNull();
  });
});

describe("today's entries", () => {
  const entry = (overrides: Partial<ReceptionRecord>): ReceptionRecord => ({
    atMs: 0, ymd: "2026-10-17", minutes: 885, slotStart: 840, action: "round", spaces: 10, line: 20,
    publishedMinutes: 45, modelMinutes: null, staffWait: 45, tempC: 18, rainMm: 0, ...overrides,
  });

  it("describes each kind of entry in reception's words", () => {
    expect(describeEntry(entry({}))).toBe("10 spaces, 20 waiting → ~45 min");
    expect(describeEntry(entry({ line: 0, publishedMinutes: 10 }))).toBe("10 spaces, 0 waiting → Under 15 min");
    expect(describeEntry(entry({ action: "confirm" }))).toBe("Looks right");
    expect(describeEntry(entry({ action: "clear" }))).toBe("Cleared the wait");
    expect(describeEntry(entry({ action: "start" }))).toBe("Started wait times");
    expect(describeEntry(entry({ action: "end" }))).toBe("Queue's gone: back to normal");
    expect(describeEntry(entry({ action: "confirm", outsideHours: true }))).toBe("Looks right (test, pool closed)");
  });
  it("lists only today's, newest first, up to the limit", () => {
    const records = [
      entry({ atMs: 1, ymd: "2026-10-16" }),
      entry({ atMs: 2 }), entry({ atMs: 3 }), entry({ atMs: 4 }),
    ];
    expect(todaysEntries(records, "2026-10-17", 2).map((record) => record.atMs)).toEqual([4, 3]);
  });
});
