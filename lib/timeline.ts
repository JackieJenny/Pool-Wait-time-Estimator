// Builds the rows the visitor page shows, and answers "what if I arrive now?".

import type { Calendar } from "@/data";
import { CLASSES, NO_CLASS_DATES } from "@/data/classes";
import { lessonsFor, slotCapacity, type SlotCapacity } from "./capacity";
import { getDayInfo, isSchoolHoliday, slotsForDay, type DayInfo } from "./dayType";
import { buildFeatures, predict, type ModelFile } from "./model";
import { addDays, daysBetween, dowOf, formatDayLabel, formatTime, toMinutes } from "./time";
import { liveEstimate, resolveWait, waitBand, type LiveOverride, type WaitBand, type WaitEstimate } from "./waitSources";
import { weatherAt, type Forecast } from "./weather";

export const LESSONS_NOTE = "Programmes pool closed: Learn to Swim";

export interface TimelineRow {
  /** Minutes since midnight. */
  start: number;
  end: number;
  label: string;
  wait: WaitEstimate;
  band: WaitBand;
  /** What changes in this slot: things are noted where they start and stop, not every hour they run. */
  notes: string[];
  /** Staff estimate as written: how many people want to be in. */
  demand: { low: number; high: number };
  /** People in the Leisure pool: the staff estimate, never above capacity. Shown only in the staff view. */
  people: { low: number; high: number };
  /** Leisure-pool capacity with the lifeguards expected on duty. */
  capacity: number;
  /** Capacity with the most lifeguards possible on poolside. */
  maxCapacity: number;
  lifeguards: SlotCapacity["lifeguards"];
  /** Demand is more than capacity, so lifeguards would be calling capacity. */
  atCapacity: boolean;
  /** People-count model prediction, or null when that model is not loaded. */
  predictedPeople: number | null;
  /** When someone arriving at the start of the row would get in. */
  inBy: number;
  pastClose: boolean;
}

export interface DayClass {
  name: string;
  start: number;
  end: number;
}

/** Why a day's waits are long. */
export type WaitReason = "weekend" | "school-holiday" | "public-holiday" | "teacher-only" | "hot" | "rain";

export interface DayTimeline {
  day: DayInfo;
  rows: TimelineRow[];
  classes: DayClass[];
  /** Empty unless the day has a long wait. */
  reasons: WaitReason[];
  /** True when the weather forecast covers this day; otherwise typical weather was used. */
  forecastWeather: boolean;
}

// The forecast counts as a reason from these levels, in line with the weather effect the model was trained on.
const HOT_FROM_C = 25;
const WET_ABOVE_MM = 0.2;

export interface BuildContext {
  /** null means the model file failed validation; waits then come from the staff table. */
  model: ModelFile | null;
  /** The people-count model for the staff view; omitted or null leaves predictions out. */
  peopleModel?: ModelFile | null;
  forecast: Forecast;
  calendar?: Calendar;
}

export type NowStatus =
  | { kind: "open"; row: TimelineRow; wait: WaitEstimate; inBy: number; pastClose: boolean }
  | { kind: "closed"; message: string };

function classesFor(day: DayInfo): DayClass[] {
  if (day.closed || NO_CLASS_DATES.includes(day.ymd)) return [];
  const dow = dowOf(day.ymd);
  return CLASSES.filter((poolClass) => poolClass.days.includes(dow))
    .map((poolClass) => ({ name: poolClass.name, start: toMinutes(poolClass.start), end: toMinutes(poolClass.end) }))
    .filter((poolClass) => poolClass.start >= day.open && poolClass.end <= day.close);
}

function reasonsFor(day: DayInfo, rows: TimelineRow[], ctx: BuildContext): WaitReason[] {
  if (!rows.some((row) => row.band === "long")) return [];

  const reasons: WaitReason[] = [];
  if (dowOf(day.ymd) >= 5) reasons.push("weekend");
  if (day.holidayReason === "public-holiday") reasons.push("public-holiday");
  else if (isSchoolHoliday(day.ymd, ctx.calendar)) reasons.push("school-holiday");
  else if (day.holidayReason === "teacher-only") reasons.push("teacher-only");

  // Only a real forecast counts: typical seasonal weather is never given as a reason.
  let hot = false;
  let wet = false;
  for (let hour = Math.floor(day.open / 60); hour * 60 < day.close; hour++) {
    const weather = ctx.forecast[`${day.ymd}T${String(hour).padStart(2, "0")}`];
    if (!weather) continue;
    if (weather.tempC >= HOT_FROM_C) hot = true;
    if (weather.rainMm > WET_ABOVE_MM) wet = true;
  }
  if (hot) reasons.push("hot");
  if (wet) reasons.push("rain");
  return reasons;
}

function notesFor(
  slots: { adults?: boolean; rock?: boolean }[],
  index: number,
  start: number,
  end: number,
  classes: DayClass[],
  lessons: { start: number; end: number }[],
): string[] {
  const notes: string[] = [];
  const slot = slots[index];
  if (slot.adults) notes.push("Adults only");

  const rockBefore = index > 0 && slots[index - 1].rock === true;
  if (slot.rock && !rockBefore) notes.push("Rock wall opens");
  if (!slot.rock && rockBefore) notes.push("Rock wall closes");

  const within = (minutes: number) => minutes >= start && minutes < end;
  for (const poolClass of classes) {
    if (within(poolClass.start) && within(poolClass.end)) {
      notes.push(`Aqua class ${formatTime(poolClass.start)}–${formatTime(poolClass.end)}`);
    } else if (within(poolClass.start)) {
      notes.push(`Aqua class starts ${formatTime(poolClass.start)}`);
    } else if (within(poolClass.end)) {
      notes.push(`Aqua class ends ${formatTime(poolClass.end)}`);
    }
  }

  if (lessons.some((lesson) => lesson.start < end && lesson.end > start)) notes.push(LESSONS_NOTE);
  return notes;
}

export function buildDayTimeline(ymd: string, ctx: BuildContext): DayTimeline {
  const day = getDayInfo(ymd, ctx.calendar);
  const forecastWeather = Object.keys(ctx.forecast).some((key) => key.startsWith(`${ymd}T`));
  if (day.closed) return { day, rows: [], classes: [], reasons: [], forecastWeather };

  const classes = classesFor(day);
  const lessons = lessonsFor(day);
  const slots = slotsForDay(day).filter((slot) => toMinutes(slot.start) < day.close);

  const rows = slots.map((slot, index): TimelineRow => {
    const start = toMinutes(slot.start);
    const end = index + 1 < slots.length ? toMinutes(slots[index + 1].start) : day.close;

    const features = buildFeatures(day, start, weatherAt(ctx.forecast, ymd, start));
    const modelMinutes = ctx.model ? predict(ctx.model, features) : null;
    const peoplePrediction = ctx.peopleModel ? predict(ctx.peopleModel, features) : NaN;
    const wait = resolveWait({ slot, modelMinutes, live: null });

    const notes = notesFor(slots, index, start, end, classes, lessons);
    // Lifeguards call capacity, so the pool never holds more than it; the rest is the queue.
    const { capacity, maxCapacity, lifeguards } = slotCapacity(day, start, end);

    const inBy = start + wait.minutes;
    return {
      start,
      end,
      label: formatTime(start),
      wait,
      band: waitBand(wait.minutes),
      notes,
      demand: { low: slot.low, high: slot.high },
      people: { low: Math.min(slot.low, capacity), high: Math.min(slot.high, capacity) },
      capacity,
      maxCapacity,
      lifeguards,
      atCapacity: slot.high > capacity,
      predictedPeople: Number.isFinite(peoplePrediction)
        ? Math.min(capacity, Math.max(0, Math.round(peoplePrediction)))
        : null,
      inBy,
      pastClose: inBy >= day.close,
    };
  });

  return { day, rows, classes, reasons: reasonsFor(day, rows, ctx), forecastWeather };
}

export function buildDays(startYmd: string, count: number, ctx: BuildContext): DayTimeline[] {
  return Array.from({ length: count }, (_, index) => buildDayTimeline(addDays(startYmd, index), ctx));
}

/** Today first, up to 7 days. The visitor may keep the page open past midnight, so never rely on array position. */
export function visibleDays(days: DayTimeline[], todayYmd: string): DayTimeline[] {
  return days.filter((timeline) => timeline.day.ymd >= todayYmd).slice(0, 7);
}

function nextOpeningMessage(days: DayTimeline[], todayYmd: string): string {
  const next = days.find((timeline) => timeline.day.ymd > todayYmd && !timeline.day.closed);
  if (!next) return "Closed.";
  const opens = formatTime(next.day.open);
  const when = formatDayLabel(next.day.ymd, todayYmd);
  return `Closed. Opens ${opens} ${when === "Tomorrow" ? "tomorrow" : when}.`;
}

export function currentStatus(
  days: DayTimeline[],
  todayYmd: string,
  nowMinutes: number,
  live: LiveOverride | null = null,
): NowStatus {
  const today = days.find((timeline) => timeline.day.ymd === todayYmd);
  if (!today) return { kind: "closed", message: "Closed." };
  const { day, rows } = today;

  if (day.closed) return { kind: "closed", message: day.closedMessage ?? "Closed today." };
  if (nowMinutes < day.open) return { kind: "closed", message: `Closed. Opens ${formatTime(day.open)}.` };

  const row = rows.find((candidate) => nowMinutes >= candidate.start && nowMinutes < candidate.end);
  if (nowMinutes >= day.close || !row) return { kind: "closed", message: nextOpeningMessage(days, todayYmd) };

  const wait: WaitEstimate = live && Number.isFinite(live.minutes) ? liveEstimate(live) : row.wait;
  const inBy = nowMinutes + wait.minutes;
  return { kind: "open", row, wait, inBy, pastClose: inBy >= day.close };
}

/** The slot with the longest wait, earliest on a tie. Null on a closed day. */
export function busiestRow(timeline: DayTimeline): TimelineRow | null {
  return timeline.rows.reduce<TimelineRow | null>(
    (busiest, row) => (busiest === null || row.wait.minutes > busiest.wait.minutes ? row : busiest),
    null,
  );
}

/** The shortest wait still to come today, earliest first on a tie. Skips slots that would not get in before close. */
export function bestRemaining(timeline: DayTimeline, nowMinutes: number): TimelineRow | null {
  let best: TimelineRow | null = null;
  for (const row of timeline.rows) {
    if (row.end <= nowMinutes) continue;
    const arrival = Math.max(row.start, nowMinutes);
    if (arrival + row.wait.minutes >= timeline.day.close) continue;
    if (!best || row.wait.minutes < best.wait.minutes) best = row;
  }
  return best;
}

/** "now" when the best slot is already under way, so the page never points at a time that has passed. */
export function bestTimeLabel(row: TimelineRow, nowMinutes: number): string {
  return row.start <= nowMinutes ? "now" : row.label;
}

/** The estimate for arriving at the start of a chosen slot, or null if the day has no slot starting then. */
export function arrivalStatus(timeline: DayTimeline, start: number): NowStatus | null {
  const row = timeline.rows.find((candidate) => candidate.start === start);
  if (!row) return null;
  return { kind: "open", row, wait: row.wait, inBy: row.inBy, pastClose: row.pastClose };
}

// Always enough for the 7-day strip plus a spare day for a page left open past midnight.
const MIN_DAYS_TO_BUILD = 8;

/** How many days to build from the start date so the calendar reaches the look-ahead end. */
export function daysToBuild(startYmd: string, lookaheadEndYmd: string): number {
  return Math.max(MIN_DAYS_TO_BUILD, daysBetween(startYmd, lookaheadEndYmd) + 2);
}

/** Estimated people queueing: the staff demand above the slot's capacity. */
export function queueFor(row: TimelineRow): { low: number; high: number } {
  return {
    low: Math.max(0, row.demand.low - row.capacity),
    high: Math.max(0, row.demand.high - row.capacity),
  };
}

export interface StaffSummary {
  /** The busiest staff range, and every slot that has it. */
  peak: { low: number; high: number; starts: number[] };
  /** Null when the people model is not loaded. */
  predictedPeak: { start: number; people: number } | null;
  /** Starts of the slots where lifeguards would be calling capacity. */
  atCapacity: number[];
  /** The slot with the lowest middle of its staff range. */
  quietest: { start: number; low: number; high: number };
}

/** Headline numbers for the staff view. Null on a closed day. */
export function staffSummary(timeline: DayTimeline): StaffSummary | null {
  const { rows } = timeline;
  if (rows.length === 0) return null;

  const highest = Math.max(...rows.map((row) => row.people.high));
  const peakRows = rows.filter((row) => row.people.high === highest);
  const peakLow = Math.max(...peakRows.map((row) => row.people.low));

  const middle = (row: TimelineRow) => (row.people.low + row.people.high) / 2;
  const quietest = rows.reduce((best, row) => (middle(row) < middle(best) ? row : best));

  const predicted = rows.filter((row) => row.predictedPeople !== null);
  const predictedPeak = predicted.length
    ? predicted.reduce((best, row) => (row.predictedPeople! > best.predictedPeople! ? row : best))
    : null;

  return {
    peak: { low: peakLow, high: highest, starts: peakRows.filter((row) => row.people.low === peakLow).map((row) => row.start) },
    predictedPeak: predictedPeak ? { start: predictedPeak.start, people: predictedPeak.predictedPeople! } : null,
    atCapacity: rows.filter((row) => row.atCapacity).map((row) => row.start),
    quietest: { start: quietest.start, low: quietest.people.low, high: quietest.people.high },
  };
}
