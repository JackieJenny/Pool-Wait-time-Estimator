// Where a wait comes from, in priority order:
//   1. live  - a wait entered by staff for right now (future admin page)
//   2. model - the ML prediction
//   3. table - the staff estimate in data/schedule.json

import type { Slot } from "@/data";

export type WaitSource = "live" | "model" | "table";
export type WaitBand = "none" | "short" | "medium" | "long";

export interface WaitEstimate {
  /** Rounded to 5 minutes; 0 means no wait. */
  minutes: number;
  source: WaitSource;
  /** Staff gave this as "or more". */
  plus: boolean;
  /** Live only: an empty line at capacity, so the wait is until the next release. */
  underFifteen?: boolean;
  /** Live only: when reception last updated it. */
  updatedMs?: number;
}

export interface LiveOverride {
  minutes: number;
  underFifteen: boolean;
  updatedMs: number;
  untilMs: number;
}

const MAX_WAIT = 180;
const HOUR_PLUS = 60;

/**
 * The staff admin page is not built yet, so there is never a live wait.
 * When it exists, this reads the current override from its data store and
 * returns null once the override has expired.
 */
export async function getLiveOverride(): Promise<LiveOverride | null> {
  return null;
}

/** Clamp to 0-180 and round to the nearest 5; anything under 2.5 becomes 0. */
export function roundWait(raw: number): number {
  const clamped = Math.min(Math.max(raw, 0), MAX_WAIT);
  return Math.round(clamped / 5) * 5;
}

export function liveEstimate(live: LiveOverride): WaitEstimate {
  return {
    minutes: roundWait(live.minutes),
    source: "live",
    plus: false,
    underFifteen: live.underFifteen,
    updatedMs: live.updatedMs,
  };
}

export function resolveWait(args: { slot: Slot; modelMinutes: number | null; live: LiveOverride | null }): WaitEstimate {
  const { slot, modelMinutes, live } = args;
  if (live && Number.isFinite(live.minutes)) {
    return liveEstimate(live);
  }
  if (modelMinutes !== null && Number.isFinite(modelMinutes)) {
    return { minutes: roundWait(modelMinutes), source: "model", plus: false };
  }
  return { minutes: roundWait(slot.wait), source: "table", plus: slot.plus === true };
}

export function formatWait(estimate: WaitEstimate): string {
  if (estimate.underFifteen) return "Under 15 min";
  if (estimate.minutes === 0) return "No wait";
  if (estimate.minutes >= HOUR_PLUS) return "1 hr+";
  return estimate.plus ? `${estimate.minutes}+ min` : `~${estimate.minutes} min`;
}

export function waitBand(minutes: number): WaitBand {
  if (minutes <= 0) return "none";
  if (minutes <= 15) return "short";
  if (minutes <= 40) return "medium";
  return "long";
}
