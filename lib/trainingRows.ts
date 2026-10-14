// Turns reception's records into rows for ml/train.py, in the same columns as the
// synthetic data. Real readings count more than synthetic rows; quiet stretches
// count a little, and only where the model already said "no wait".

import { getDayInfo, slotsForDay } from "./dayType";
import { buildFeatures } from "./model";
import type { ReceptionRecord } from "./store";
import { toMinutes } from "./time";
import type { DayTimeline } from "./timeline";
import { weatherAt, type Forecast, type Weather } from "./weather";

export const TRAINING_COLUMNS = [
  "date", "dow", "hour", "weekend_pattern", "early_close", "temp_c", "rain_mm",
  "staff_wait", "wait_min", "weight", "source",
] as const;

export type TrainingRow = {
  date: string;
  dow: number;
  hour: number;
  weekend_pattern: number;
  early_close: number;
  temp_c: number;
  rain_mm: number;
  staff_wait: number;
  wait_min: number;
  weight: number;
  source: "reception" | "silence";
};

export const RECORD_WEIGHT = 5;
export const SILENCE_WEIGHT = 0.5;
const QUIET_MINUTES = 60;

function row(
  ymd: string,
  slotStart: number,
  weather: Weather,
  label: Pick<TrainingRow, "staff_wait" | "wait_min" | "weight" | "source">,
): TrainingRow {
  const [dow, hour, weekendPattern, earlyClose, tempC, rainMm] = buildFeatures(getDayInfo(ymd), slotStart, weather);
  return {
    date: ymd, dow, hour, weekend_pattern: weekendPattern, early_close: earlyClose, temp_c: tempC, rain_mm: rainMm,
    ...label,
  };
}

/** One row per reception action that says what the wait was. Starting a queue says nothing yet. */
export function recordRows(records: ReceptionRecord[]): TrainingRow[] {
  return records
    .filter((record) => record.action !== "start" && record.publishedMinutes !== null && !record.outsideHours)
    .map((record) =>
      row(record.ymd, record.slotStart, { tempC: record.tempC, rainMm: record.rainMm }, {
        staff_wait: record.staffWait,
        wait_min: record.action === "clear" || record.action === "end" ? 0 : record.publishedMinutes!,
        weight: RECORD_WEIGHT,
        source: "reception",
      }),
    );
}

/**
 * Weak "no wait" rows for quiet slots: the model predicted no wait and reception did
 * nothing within an hour either side. Busy slots with no entry are never used, since
 * reception may just have been too busy to update.
 */
export function silenceRows(records: ReceptionRecord[], timelines: DayTimeline[], forecast: Forecast = {}): TrainingRow[] {
  if (records.length === 0) return [];
  const dates = records.map((record) => record.ymd).sort();
  const first = dates[0];
  const last = dates.at(-1)!;

  return timelines
    .filter((timeline) => timeline.day.ymd >= first && timeline.day.ymd <= last)
    .flatMap((timeline) => {
      const { day } = timeline;
      const tableWaits = new Map(slotsForDay(day).map((slot) => [toMinutes(slot.start), slot.wait]));
      const sameDay = records.filter((record) => record.ymd === day.ymd);
      return timeline.rows
        .filter((slot) => slot.wait.minutes === 0)
        .filter((slot) =>
          sameDay.every((record) => record.minutes < slot.start - QUIET_MINUTES || record.minutes >= slot.end + QUIET_MINUTES),
        )
        .map((slot) =>
          row(day.ymd, slot.start, weatherAt(forecast, day.ymd, slot.start), {
            staff_wait: tableWaits.get(slot.start) ?? 0,
            wait_min: 0,
            weight: SILENCE_WEIGHT,
            source: "silence",
          }),
        );
    });
}

export function toCsv(rows: TrainingRow[]): string {
  const lines = rows.map((entry) => TRAINING_COLUMNS.map((column) => entry[column]).join(","));
  return [TRAINING_COLUMNS.join(","), ...lines].join("\n") + "\n";
}
