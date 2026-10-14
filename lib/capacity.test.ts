import { describe, expect, it } from "vitest";
import { LIFEGUARDS } from "@/data";
import { capacityForLifeguards, slotCapacity } from "./capacity";
import { getDayInfo } from "./dayType";

const at = (ymd: string, start: number, end: number, config = LIFEGUARDS) =>
  slotCapacity(getDayInfo(ymd), start, end, config);

describe("capacityForLifeguards", () => {
  it("converts Leisure-pool lifeguards to a capacity", () => {
    expect([0, 1, 2, 3, 4].map((n) => capacityForLifeguards(n))).toEqual([0, 40, 80, 120, 150]);
  });
  it("stays at the top of the table beyond it", () => {
    expect(capacityForLifeguards(6)).toBe(150);
  });
});

describe("slotCapacity", () => {
  it("keeps one of three weekday lifeguards in the open Programmes pool", () => {
    expect(at("2026-10-14", 600, 660)).toMatchObject({
      capacity: 80, lifeguards: { expected: 3, leisure: 2, programmesOpen: true },
    });
  });
  it("puts every lifeguard in the Leisure pool during Learn to Swim", () => {
    expect(at("2026-10-14", 960, 1020)).toMatchObject({
      capacity: 120, lifeguards: { expected: 3, leisure: 3, programmesOpen: false },
    });
  });
  it("uses the lower capacity for an hour that is half and half", () => {
    expect(at("2026-10-14", 900, 960).capacity).toBe(80); // lessons start 3:15pm
    expect(at("2026-10-14", 1140, 1200).capacity).toBe(80); // lessons end 7:30pm
    expect(at("2026-10-17", 720, 780).capacity).toBe(120); // weekend lessons end 12:45pm
  });
  it("gives weekends four lifeguards: 150 during lessons, 120 after", () => {
    expect(at("2026-10-17", 540, 600).capacity).toBe(150);
    expect(at("2026-10-17", 840, 900).capacity).toBe(120);
  });
  it("uses the weekend roster in the school holidays", () => {
    expect(at("2026-10-01", 420, 480)).toMatchObject({ capacity: 120, lifeguards: { expected: 4, leisure: 3 } });
    expect(at("2026-10-01", 960, 1020).capacity).toBe(150);
  });
  it("gives a separate maximum from the most lifeguards possible", () => {
    const config = {
      ...LIFEGUARDS,
      roster: { ...LIFEGUARDS.roster, weekday: [{ start: "05:30", end: "21:45", expected: 3, max: 4 }] },
    };
    expect(at("2026-10-14", 600, 660, config)).toMatchObject({ capacity: 80, maxCapacity: 120, lifeguards: { max: 4 } });
  });
  it("follows roster blocks through the day", () => {
    const config = {
      ...LIFEGUARDS,
      roster: {
        ...LIFEGUARDS.roster,
        weekday: [
          { start: "05:30", end: "12:00", expected: 2, max: 3 },
          { start: "12:00", end: "21:45", expected: 3, max: 3 },
        ],
      },
    };
    expect(at("2026-10-14", 600, 660, config).capacity).toBe(40);
    expect(at("2026-10-14", 780, 840, config).capacity).toBe(80);
  });
});
