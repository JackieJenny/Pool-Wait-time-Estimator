import { describe, expect, it } from "vitest";
import { CALENDAR } from "@/data";
import { getDayInfo, slotsForDay } from "./dayType";

describe("getDayInfo", () => {
  it("uses the weekday pattern on a term-time weekday", () => {
    expect(getDayInfo("2026-10-14")).toMatchObject({
      pattern: "weekday", open: 330, close: 1305, capacity: 120, earlyClose: false, closed: false,
    });
  });
  it("uses the weekend pattern on a Saturday", () => {
    expect(getDayInfo("2026-10-17")).toMatchObject({ pattern: "weekend", open: 480, close: 1125, capacity: 150 });
  });
  it("gives a school-holiday weekday weekend crowds but weekday hours", () => {
    expect(getDayInfo("2026-10-01")).toMatchObject({
      pattern: "weekend", hoursPattern: "weekday", holidayReason: "school-holiday", open: 330, close: 1305, capacity: 150,
    });
  });
  it("gives a public holiday weekend crowds and weekend hours", () => {
    expect(getDayInfo("2026-10-26")).toMatchObject({ pattern: "weekend", hoursPattern: "weekend", open: 480, close: 1125 });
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
  it("closes at 7pm when training falls in the school holidays", () => {
    expect(getDayInfo("2026-10-01", { ...CALENDAR, lifeguardTraining: ["2026-10-01"] })).toMatchObject({
      pattern: "weekend", close: 1140, earlyClose: true,
    });
  });
  it("keeps the weekend close when training falls on a public holiday", () => {
    const calendar = { ...CALENDAR, publicHolidays: ["2026-10-15"], lifeguardTraining: ["2026-10-15"] };
    expect(getDayInfo("2026-10-15", calendar)).toMatchObject({ pattern: "weekend", close: 1125, earlyClose: false });
  });
  it("marks a closed date with its message", () => {
    const calendar = { ...CALENDAR, closedDates: { "2026-12-25": "Closed for Christmas Day" } };
    expect(getDayInfo("2026-12-25", calendar)).toMatchObject({ closed: true, closedMessage: "Closed for Christmas Day" });
  });
  it("marks a teacher-only day as a weekend", () => {
    expect(getDayInfo("2026-10-14", { ...CALENDAR, teacherOnlyDays: ["2026-10-14"] })).toMatchObject({
      pattern: "weekend", hoursPattern: "weekday", holidayReason: "teacher-only", close: 1305,
    });
  });
});

describe("slotsForDay", () => {
  const starts = (ymd: string) => slotsForDay(getDayInfo(ymd)).map((slot) => slot.start);

  it("uses the weekday slots on a term-time weekday", () => {
    expect(starts("2026-10-14")).toHaveLength(16);
    expect(slotsForDay(getDayInfo("2026-10-14"))[2]).toMatchObject({ start: "08:00", low: 40, high: 80 });
  });
  it("uses the weekend slots on a Saturday and a public holiday", () => {
    expect(starts("2026-10-17")).toEqual(["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"]);
    expect(starts("2026-10-26")).toHaveLength(11);
  });
  it("wraps the weekend slots in weekday early-morning and evening slots in the school holidays", () => {
    const slots = slotsForDay(getDayInfo("2026-10-01"));
    expect(slots.map((slot) => slot.start)).toEqual([
      "05:30", "07:00", "08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00",
      "19:00", "20:00", "21:00",
    ]);
    expect(slots[1]).toMatchObject({ start: "07:00", low: 30, high: 40, wait: 0 }); // weekday early morning
    expect(slots[6]).toMatchObject({ start: "12:00", low: 140, high: 160, wait: 60 }); // weekend daytime
    expect(slots[13]).toMatchObject({ start: "19:00", adults: true, wait: 0 }); // weekday adults-only evening
  });
  it("gives each slot the capacity of the pattern it came from", () => {
    const holiday = slotsForDay(getDayInfo("2026-10-01"));
    expect([holiday[1].capacity, holiday[6].capacity, holiday[13].capacity]).toEqual([120, 150, 120]);
    expect(slotsForDay(getDayInfo("2026-10-14")).every((slot) => slot.capacity === 120)).toBe(true);
    expect(slotsForDay(getDayInfo("2026-10-17")).every((slot) => slot.capacity === 150)).toBe(true);
  });
});
