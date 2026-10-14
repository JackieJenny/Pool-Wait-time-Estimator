// Reception's live wait. At capacity, lifeguards count heads every 15 minutes and
// release spaces in steps of 5; reception lets that many in from the line.
// People get in in batches, so the wait counts whole release rounds.

import type { LiveOverride } from "./waitSources";

export type Spaces = 0 | 5 | 10 | 15 | 20 | 25;
export const SPACES: readonly Spaces[] = [0, 5, 10, 15, 20, 25];

export interface Round {
  atMs: number;
  /** Spaces the lifeguards released this round. */
  spaces: Spaces;
  /** People still waiting after this round. */
  line: number;
}

export const ROUND_MINUTES = 15;
export const ROUND_EXPIRY_MINUTES = 30;
const ROUNDS_AVERAGED = 3;
const MAX_WAIT = 180;
const MINUTE_MS = 60_000;

function latestFirst(rounds: Round[]): Round[] {
  return [...rounds].sort((a, b) => b.atMs - a.atMs);
}

/** Mean spaces released over the most recent rounds (up to 3). */
export function averageSpaces(rounds: Round[]): number {
  const recent = latestFirst(rounds).slice(0, ROUNDS_AVERAGED);
  if (recent.length === 0) return 0;
  return recent.reduce((sum, round) => sum + round.spaces, 0) / recent.length;
}

/** The wait for someone joining the line now, or null once the last round is over 30 minutes old. */
export function roundOverride(rounds: Round[], nowMs: number): LiveOverride | null {
  const last = latestFirst(rounds)[0];
  if (!last) return null;
  const untilMs = last.atMs + ROUND_EXPIRY_MINUTES * MINUTE_MS;
  if (nowMs > untilMs) return null;

  const average = averageSpaces(rounds);
  // An overdue release counts as happening now, never as negative time.
  const untilRelease = Math.max(0, (last.atMs + ROUND_MINUTES * MINUTE_MS - nowMs) / MINUTE_MS);
  // A new arrival is one place behind everyone already waiting.
  const roundsToWait = average === 0 ? Infinity : Math.ceil((last.line + 1) / average);
  const minutes = Math.min(untilRelease + ROUND_MINUTES * (roundsToWait - 1), MAX_WAIT);
  return { minutes, underFifteen: last.line === 0, updatedMs: last.atMs, untilMs };
}
