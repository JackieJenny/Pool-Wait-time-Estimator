import { describe, expect, it } from "vitest";
import {
  addDays,
  aucklandNow,
  dayParts,
  daysBetween,
  dowOf,
  formatDayLabel,
  formatMonth,
  formatTime,
  monthGrid,
  parseDemoDate,
  parseDemoTime,
  toMinutes,
} from "./time";

describe("aucklandNow", () => {
  it("converts a UTC instant to Auckland date and minutes (NZDT)", () => {
    expect(aucklandNow(new Date("2026-10-01T00:00:00Z"))).toEqual({ ymd: "2026-10-01", minutes: 780 });
  });
  it("is on standard time just before daylight saving starts", () => {
    expect(aucklandNow(new Date("2026-09-26T13:30:00Z"))).toEqual({ ymd: "2026-09-27", minutes: 90 });
  });
  it("skips from 2am to 3am when daylight saving starts", () => {
    expect(aucklandNow(new Date("2026-09-26T14:30:00Z"))).toEqual({ ymd: "2026-09-27", minutes: 210 });
  });
});

describe("date helpers", () => {
  it("gives the day of week with Monday as 0", () => {
    expect(dowOf("2026-10-01")).toBe(3);
    expect(dowOf("2026-10-04")).toBe(6);
  });
  it("adds days across a month end", () => {
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
  });
  it("parses HH:MM to minutes", () => {
    expect(toMinutes("05:30")).toBe(330);
  });
  it("formats minutes as a 12-hour time", () => {
    expect(formatTime(690)).toBe("11:30am");
    expect(formatTime(480)).toBe("8am");
    expect(formatTime(1305)).toBe("9:45pm");
    expect(formatTime(720)).toBe("12pm");
  });
  it("splits a date into weekday and day-month", () => {
    expect(dayParts("2026-10-03")).toEqual({ weekday: "Sat", date: "3 Oct" });
    expect(dayParts("2027-01-01")).toEqual({ weekday: "Fri", date: "1 Jan" });
  });
  it("labels days relative to today", () => {
    expect(formatDayLabel("2026-10-01", "2026-10-01")).toBe("Today");
    expect(formatDayLabel("2026-10-02", "2026-10-01")).toBe("Tomorrow");
    expect(formatDayLabel("2026-10-03", "2026-10-01")).toBe("Sat 3 Oct");
  });
});

describe("parseDemoTime", () => {
  it("reads a 24-hour HH:MM time as minutes", () => {
    expect(parseDemoTime("13:00")).toBe(780);
    expect(parseDemoTime("9:30")).toBe(570);
    expect(parseDemoTime("00:00")).toBe(0);
  });
  it("ignores anything that is not a valid time", () => {
    expect(parseDemoTime(undefined)).toBeNull();
    expect(parseDemoTime("")).toBeNull();
    expect(parseDemoTime("1pm")).toBeNull();
    expect(parseDemoTime("25:00")).toBeNull();
    expect(parseDemoTime("13:75")).toBeNull();
    expect(parseDemoTime(["13:00", "14:00"])).toBeNull();
  });
});

describe("parseDemoDate", () => {
  it("accepts a real YYYY-MM-DD date", () => {
    expect(parseDemoDate("2026-10-14")).toBe("2026-10-14");
    expect(parseDemoDate("2028-02-29")).toBe("2028-02-29");
  });
  it("ignores anything that is not a real date", () => {
    expect(parseDemoDate(undefined)).toBeNull();
    expect(parseDemoDate("")).toBeNull();
    expect(parseDemoDate("14/10/2026")).toBeNull();
    expect(parseDemoDate("2026-13-01")).toBeNull();
    expect(parseDemoDate("2026-02-30")).toBeNull();
    expect(parseDemoDate(["2026-10-14"])).toBeNull();
  });
});

describe("daysBetween", () => {
  it("counts whole days from one date to another", () => {
    expect(daysBetween("2026-10-15", "2026-10-15")).toBe(0);
    expect(daysBetween("2026-10-15", "2026-12-31")).toBe(77);
    expect(daysBetween("2026-12-31", "2026-10-15")).toBe(-77);
  });
});

describe("monthGrid", () => {
  it("lays a month out in Monday-first weeks, padded with nulls", () => {
    const october = monthGrid("2026-10");
    expect(october).toHaveLength(5);
    expect(october[0]).toEqual([null, null, null, "2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"]);
    expect(october[4]).toEqual(["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", null]);
  });
  it("handles a month that starts on a Monday", () => {
    const february = monthGrid("2027-02");
    expect(february[0][0]).toBe("2027-02-01");
    expect(february).toHaveLength(4);
  });
});

describe("formatMonth", () => {
  it("names the month and year", () => {
    expect(formatMonth("2026-10")).toBe("October 2026");
    expect(formatMonth("2026-12")).toBe("December 2026");
  });
});
