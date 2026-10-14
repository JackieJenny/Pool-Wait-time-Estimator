// Server-side only: what happens when reception taps a button on /admin.
// Kept free of Next.js so it can be tested directly; app/admin/actions.ts wires it up.

import { slotsForDay } from "./dayType";
import { STATE_KEY } from "./live";
import { applyAction, INITIAL_STATE, liveOverride, parseAction, type ReceptionAction, type ReceptionState } from "./reception";
import type { ReceptionRecord, Store } from "./store";
import { aucklandNow, toMinutes } from "./time";
import { currentStatus, type DayTimeline, type TimelineRow } from "./timeline";
import { roundWait } from "./waitSources";
import { weatherAt, type Forecast } from "./weather";

export interface ActionDeps {
  store: Store;
  nowMs: number;
  authed: boolean;
  /** Today's timeline, built with the wait model, so records can say what it predicted. */
  today: DayTimeline;
  forecast: Forecast;
}

export type ActionResult =
  | { ok: true; state: ReceptionState; action: ReceptionAction["kind"] }
  | { ok: false; error: string };

const MINUTE_MS = 60_000;

export async function runAction(
  deps: ActionDeps,
  input: { kind?: unknown; spaces?: unknown; line?: unknown },
): Promise<ActionResult> {
  const { nowMs, authed, today } = deps;
  if (!authed) return { ok: false, error: "Please log in again." };

  const { ymd, minutes } = aucklandNow(new Date(nowMs));
  const status = currentStatus([today], ymd, minutes);
  if (status.kind === "closed") return { ok: false, error: "The pool is closed." };
  const { row } = status;

  try {
    return await save(deps, input, row, minutes, ymd);
  } catch {
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}

async function save(
  { store, nowMs, today, forecast }: ActionDeps,
  input: { kind?: unknown; spaces?: unknown; line?: unknown },
  row: TimelineRow,
  minutes: number,
  ymd: string,
): Promise<ActionResult> {
  const action = parseAction(input);
  const state = (await store.getJson<ReceptionState>(STATE_KEY)) ?? INITIAL_STATE;
  const slotEndMs = nowMs - (nowMs % MINUTE_MS) + (row.end - minutes) * MINUTE_MS;
  const next = action && applyAction(state, action, nowMs, slotEndMs);
  if (!action || !next) return { ok: false, error: "That isn't available right now." };

  await store.setJson(STATE_KEY, next);
  const live = liveOverride(next, nowMs);
  const slot = slotsForDay(today.day).find((candidate) => toMinutes(candidate.start) === row.start);
  const weather = weatherAt(forecast, ymd, minutes);
  const record: ReceptionRecord = {
    atMs: nowMs,
    ymd,
    minutes,
    slotStart: row.start,
    action: action.kind,
    spaces: action.kind === "round" ? action.spaces : null,
    line: action.kind === "round" ? action.line : null,
    publishedMinutes: live ? roundWait(live.minutes) : row.wait.minutes,
    modelMinutes: row.wait.source === "model" ? row.wait.minutes : null,
    staffWait: slot?.wait ?? 0,
    tempC: weather.tempC,
    rainMm: weather.rainMm,
  };
  await store.pushRecord(record);
  return { ok: true, state: next, action: action.kind };
}
