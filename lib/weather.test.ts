import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchForecast, parseForecast, seasonalWeather, weatherAt } from "./weather";

const ok = {
  hourly: {
    time: ["2026-10-01T11:00", "2026-10-01T12:00"],
    temperature_2m: [17.2, 18],
    precipitation: [0, 0.4],
  },
};

describe("parseForecast", () => {
  it("keys each hour by date and hour", () => {
    expect(parseForecast(ok)).toEqual({
      "2026-10-01T11": { tempC: 17.2, rainMm: 0 },
      "2026-10-01T12": { tempC: 18, rainMm: 0.4 },
    });
  });
  it("skips hours with missing values", () => {
    const partial = { hourly: { time: ["2026-10-01T11:00", "2026-10-01T12:00"], temperature_2m: [null, 18], precipitation: [0] } };
    expect(parseForecast(partial)).toEqual({});
  });
  it("returns nothing for a malformed payload", () => {
    expect(parseForecast(null)).toEqual({});
    expect(parseForecast({ hourly: "x" })).toEqual({});
    expect(parseForecast({ hourly: { time: "x" } })).toEqual({});
    expect(parseForecast({ hourly: { time: [42], temperature_2m: [1], precipitation: [1] } })).toEqual({});
  });
});

describe("weatherAt", () => {
  it("uses the forecast for the hour the time falls in", () => {
    expect(weatherAt(parseForecast(ok), "2026-10-01", 690)).toEqual({ tempC: 17.2, rainMm: 0 });
  });
  it("falls back to seasonal weather when the hour is missing", () => {
    expect(weatherAt(parseForecast(ok), "2026-10-01", 900)).toEqual(seasonalWeather("2026-10-01", 900));
    expect(weatherAt({}, "2026-01-10", 900)).toEqual({ tempC: 24, rainMm: 0 });
  });
});

describe("seasonalWeather", () => {
  it("is warmest at 3pm and coolest at 3am", () => {
    expect(seasonalWeather("2026-07-10", 900)).toEqual({ tempC: 15, rainMm: 0 });
    expect(seasonalWeather("2026-07-10", 180)).toEqual({ tempC: 7, rainMm: 0 });
  });
});

describe("fetchForecast", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns the parsed forecast on success", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(ok), { status: 200 })));
    expect(await fetchForecast()).toEqual(parseForecast(ok));
  });
  it("returns nothing when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network down"); }));
    expect(await fetchForecast()).toEqual({});
  });
  it("returns nothing on a server error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("oops", { status: 500 })));
    expect(await fetchForecast()).toEqual({});
  });
  it("returns nothing when the body is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 200 })));
    expect(await fetchForecast()).toEqual({});
  });
});
