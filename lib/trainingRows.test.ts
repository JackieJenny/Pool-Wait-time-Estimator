import { describe, expect, it } from "vitest";
import { getDayInfo } from "./dayType";
import { buildFeatures } from "./model";
import type { ReceptionRecord } from "./store";
import { buildDayTimeline } from "./timeline";
import { recordRows, silenceRows, toCsv, TRAINING_COLUMNS } from "./trainingRows";

const record = (overrides: Partial<ReceptionRecord>): ReceptionRecord => ({
  atMs: 0, ymd: "2026-10-17", minutes: 885, slotStart: 840, action: "round", spaces: 10, line: 24,
  publishedMinutes: 45, modelMinutes: 55, staffWait: 45, tempC: 18, rainMm: 0.4,
  ...overrides,
});

describe("recordRows", () => {
  it("turns a round into a strongly weighted row with the model's features", () => {
    const [row] = recordRows([record({})]);
    const features = buildFeatures(getDayInfo("2026-10-17"), 840, { tempC: 18, rainMm: 0.4 });
    expect(row).toEqual({
      date: "2026-10-17", dow: features[0], hour: features[1], weekend_pattern: features[2], early_close: features[3],
      temp_c: 18, rain_mm: 0.4, staff_wait: 45, wait_min: 45, weight: 5, source: "reception",
    });
  });
  it("labels clears and ends as no wait, and skips starts", () => {
    const rows = recordRows([
      record({ action: "start" }),
      record({ action: "clear", publishedMinutes: 0 }),
      record({ action: "end", publishedMinutes: 0 }),
      record({ action: "confirm", publishedMinutes: 10 }),
    ]);
    expect(rows.map((row) => row.wait_min)).toEqual([0, 0, 10]);
  });
});

describe("recordRows outside opening hours", () => {
  it("leaves out entries made while the pool was closed, which were only tests", () => {
    expect(recordRows([record({ outsideHours: true })])).toEqual([]);
  });
});

describe("silenceRows", () => {
  const timeline = buildDayTimeline("2026-10-20", { model: null, forecast: {} });
  const rows = silenceRows([record({ ymd: "2026-10-20", minutes: 600, slotStart: 600, action: "confirm" })], [timeline]);
  const hours = rows.map((row) => row.hour);

  it("leaves out slots within an hour of reception activity", () => {
    expect(hours).not.toContain(9);
    expect(hours).not.toContain(10);
    expect(hours).not.toContain(11);
  });
  it("counts quiet, predicted-no-wait slots as weak no-wait labels", () => {
    expect(rows.find((row) => row.hour === 14)).toMatchObject({ wait_min: 0, weight: 0.5, source: "silence" });
  });
  it("never counts a slot that was predicted to have a wait", () => {
    expect(hours).not.toContain(16);
    expect(rows.every((row) => row.staff_wait === 0)).toBe(true);
  });
  it("only covers days reception used the dashboard", () => {
    const other = buildDayTimeline("2026-10-21", { model: null, forecast: {} });
    expect(silenceRows([record({ ymd: "2026-10-20", minutes: 600 })], [timeline, other]).every((row) => row.date === "2026-10-20")).toBe(true);
  });
});

describe("toCsv", () => {
  it("starts with the training columns", () => {
    const csv = toCsv(recordRows([record({})]));
    const lines = csv.trimEnd().split("\n");
    expect(lines[0]).toBe(TRAINING_COLUMNS.join(","));
    expect(lines).toHaveLength(2);
    expect(lines[1].startsWith("2026-10-17,")).toBe(true);
  });
});
