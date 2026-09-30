// Hourly weather for Albany, Auckland, used as a model input.
// Any failure falls back to typical seasonal values so the page always renders.

import { CLIMATE } from "@/data";

export interface Weather {
  tempC: number;
  rainMm: number;
}

/** Keyed by "YYYY-MM-DDTHH" in Auckland time. */
export type Forecast = Record<string, Weather>;

const FORECAST_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=-36.727&longitude=174.700" +
  "&hourly=temperature_2m,precipitation&timezone=Pacific%2FAuckland&forecast_days=8";
const REVALIDATE_SECONDS = 3600;
const TIMEOUT_MS = 4000;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Skips any hour with a missing or invalid value. Never throws. */
export function parseForecast(json: unknown): Forecast {
  const forecast: Forecast = {};
  const hourly = (json as { hourly?: unknown } | null)?.hourly as Record<string, unknown> | undefined;
  if (typeof hourly !== "object" || hourly === null) return forecast;
  const { time, temperature_2m: temps, precipitation: rain } = hourly;
  if (!Array.isArray(time) || !Array.isArray(temps) || !Array.isArray(rain)) return forecast;

  time.forEach((stamp, index) => {
    if (typeof stamp !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}/.test(stamp)) return;
    const tempC = temps[index];
    const rainMm = rain[index];
    if (!isFiniteNumber(tempC) || !isFiniteNumber(rainMm)) return;
    forecast[stamp.slice(0, 13)] = { tempC, rainMm };
  });
  return forecast;
}

/** Resolves to an empty forecast on any failure. */
export async function fetchForecast(): Promise<Forecast> {
  try {
    const response = await fetch(FORECAST_URL, {
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return {};
    return parseForecast(await response.json());
  } catch {
    return {};
  }
}

/** Typical weather for the month and time of day. Mirrors ml/generate_data.py without the noise. */
export function seasonalWeather(ymd: string, minutes: number): Weather {
  const month = Number(ymd.slice(5, 7)) - 1;
  const hour = minutes / 60;
  const tempC = CLIMATE.monthlyMeanTempC[month] + 4 * Math.cos(((hour - 15) / 24) * 2 * Math.PI);
  return { tempC: Math.round(tempC * 10) / 10, rainMm: 0 };
}

export function weatherAt(forecast: Forecast, ymd: string, minutes: number): Weather {
  const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
  return forecast[`${ymd}T${hour}`] ?? seasonalWeather(ymd, minutes);
}
