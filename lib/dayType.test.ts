import { describe, expect, it } from "vitest";
import { CALENDAR } from "@/data";
import { getDayInfo } from "./dayType";

describe("getDayInfo", () => {
  it("uses the weekday pattern on a term-time weekday", () => {
    expect(getDayInfo("2026-10-14")).toMatchObject({
      pattern: "weekday", open: 330, close: 1305, capacity: 120, earlyClose: false, closed: false,
    });
  });
  it("uses the weekend pattern on a Saturday", () => {
    expect(getDayInfo("2026-10-17")).toMatchObject({ pattern: "weekend", open: 480, close: 1125, capacity: 150 });
  });
  it("treats a school-holiday weekday as a weekend", () => {
    expect(getDayInfo("2026-10-01")).toMatchObject({ pattern: "weekend", holidayReason: "school-holiday" });
  });
  it("treats a public holiday as a weekend", () => {
    expect(getDayInfo("2026-10-26")).toMatchObject({ pattern: "weekend", holidayReason: "public-holiday" });
  });
  it("closes at 7pm on a lifeguard-training Thursday", () => {
    expect(getDayInfo("2026-10-15")).toMatchObject({ pattern: "weekday", earlyClose: true, close: 1140 });
  });
  it("falls back to day of week for dates beyond the holiday lists", () => {
    expect(getDayInfo("2029-03-07")).toMatchObject({ pattern: "weekday", closed: false });
    expect(getDayInfo("2029-03-10")).toMatchObject({ pattern: "weekend", closed: false });
  });
  it("keeps the weekend close when training falls on a holiday", () => {
    expect(getDayInfo("2026-10-01", { ...CALENDAR, lifeguardTraining: ["2026-10-01"] })).toMatchObject({
      pattern: "weekend", close: 1125, earlyClose: false,
    });
  });
  it("marks a closed date with its message", () => {
    const calendar = { ...CALENDAR, closedDates: { "2026-12-25": "Closed for Christmas Day" } };
    expect(getDayInfo("2026-12-25", calendar)).toMatchObject({ closed: true, closedMessage: "Closed for Christmas Day" });
  });
  it("marks a teacher-only day as a weekend", () => {
    expect(getDayInfo("2026-10-14", { ...CALENDAR, teacherOnlyDays: ["2026-10-14"] })).toMatchObject({
      pattern: "weekend", holidayReason: "teacher-only",
    });
  });
});
