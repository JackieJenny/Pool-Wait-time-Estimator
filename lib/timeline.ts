// Builds the rows the visitor page shows, and answers "what if I arrive now?".

import { SCHEDULE, type Calendar } from "@/data";
import { CLASSES, NO_CLASS_DATES } from "@/data/classes";
import { getDayInfo, type DayInfo } from "./dayType";
import { buildFeatures, predict, type ModelFile } from "./model";
import { addDays, dowOf, formatDayLabel, formatTime, toMinutes } from "./time";
import { resolveWait, roundWait, waitBand, type LiveOverride, type WaitBand, type WaitEstimate } from "./waitSources";
import { weatherAt, type Forecast } from "./weather";

export type Tag = "adults" | "rock" | "class";

export interface TimelineRow {
  /** Minutes since midnight. */
  start: number;
  end: number;
  label: string;
  wait: WaitEstimate;
  band: WaitBand;
  tags: Tag[];
  /** Usual number of people, from staff. Shown only in the busy section. */
  people: { low: number; high: number };
  /** When someone arriving at the start of the row would get in. */
  inBy: number;
  pastClose: boolean;
}

export interface DayClass {
  name: string;
  start: number;
  end: number;
}

export interface DayTimeline {
  day: DayInfo;
  rows: TimelineRow[];
  classes: DayClass[];
}

export interface BuildContext {
  /** null means the model file failed validation; waits then come from the staff table. */
  model: ModelFile | null;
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

export function buildDayTimeline(ymd: string, ctx: BuildContext): DayTimeline {
  const day = getDayInfo(ymd, ctx.calendar);
  if (day.closed) return { day, rows: [], classes: [] };

  const classes = classesFor(day);
  const slots = SCHEDULE[day.pattern].slots.filter((slot) => toMinutes(slot.start) < day.close);

  const rows = slots.map((slot, index): TimelineRow => {
    const start = toMinutes(slot.start);
    const end = index + 1 < slots.length ? toMinutes(slots[index + 1].start) : day.close;

    const modelMinutes = ctx.model
      ? predict(ctx.model, buildFeatures(day, start, weatherAt(ctx.forecast, ymd, start)))
      : null;
    const wait = resolveWait({ slot, modelMinutes, live: null });

    const tags: Tag[] = [];
    if (slot.adults) tags.push("adults");
    if (slot.rock) tags.push("rock");
    if (classes.some((poolClass) => poolClass.start >= start && poolClass.start < end)) tags.push("class");

    const inBy = start + wait.minutes;
    return {
      start,
      end,
      label: formatTime(start),
      wait,
      band: waitBand(wait.minutes),
      tags,
      people: { low: slot.low, high: slot.high },
      inBy,
      pastClose: inBy >= day.close,
    };
  });

  return { day, rows, classes };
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

  const wait: WaitEstimate =
    live && Number.isFinite(live.minutes) ? { minutes: roundWait(live.minutes), source: "live", plus: false } : row.wait;
  const inBy = nowMinutes + wait.minutes;
  return { kind: "open", row, wait, inBy, pastClose: inBy >= day.close };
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
