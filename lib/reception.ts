// Reception's live wait. At capacity, lifeguards count heads every 15 minutes and
// release spaces in steps of 5; reception lets that many in from the line.
// People get in in batches, so the wait counts whole release rounds.

import type { ReceptionRecord } from "./store";
import { formatWait, type LiveOverride } from "./waitSources";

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
  // "Under 15 min" only while spaces are being released; with none, even an empty line waits.
  return { minutes, underFifteen: last.line === 0 && average > 0, updatedMs: last.atMs, untilMs };
}

export interface ReceptionState {
  /** "rounds" while the pool is at capacity and reception is entering headcount rounds. */
  mode: "normal" | "rounds";
  /** The most recent rounds, up to 3. */
  rounds: Round[];
  /** When reception last cleared the wait (or ended a queue), and until when "No wait" holds. */
  clearedAtMs: number | null;
  clearedUntilMs: number | null;
  /** When reception last tapped Looks right. Older saved states may not have it. */
  confirmedAtMs?: number | null;
}

export const INITIAL_STATE: ReceptionState = {
  mode: "normal",
  rounds: [],
  clearedAtMs: null,
  clearedUntilMs: null,
  confirmedAtMs: null,
};

export type ReceptionAction =
  | { kind: "confirm" }
  | { kind: "clear" }
  | { kind: "start" }
  | { kind: "round"; spaces: Spaces; line: number }
  | { kind: "end" };

const MAX_LINE = 300;

function wholeNumber(value: unknown): number | null {
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isInteger(number) ? number : null;
}

/** Validates a submitted action. Form fields arrive as strings. */
export function parseAction(input: { kind?: unknown; spaces?: unknown; line?: unknown }): ReceptionAction | null {
  switch (input.kind) {
    case "confirm":
    case "clear":
    case "start":
    case "end":
      return { kind: input.kind };
    case "round": {
      const spaces = wholeNumber(input.spaces);
      const line = wholeNumber(input.line);
      if (spaces === null || !SPACES.includes(spaces as Spaces)) return null;
      if (line === null || line < 0 || line > MAX_LINE) return null;
      return { kind: "round", spaces: spaces as Spaces, line };
    }
    default:
      return null;
  }
}

/** The state after an action, or null when the action is not available in this mode. */
export function applyAction(
  state: ReceptionState,
  action: ReceptionAction,
  nowMs: number,
  slotEndMs: number,
): ReceptionState | null {
  const normal = state.mode === "normal";
  switch (action.kind) {
    case "confirm":
      return normal ? { ...state, confirmedAtMs: nowMs } : null;
    case "clear":
      return normal ? { ...state, clearedAtMs: nowMs, clearedUntilMs: slotEndMs, confirmedAtMs: null } : null;
    case "start":
      return normal ? { ...INITIAL_STATE, mode: "rounds" } : null;
    case "round": {
      if (normal) return null;
      const round: Round = { atMs: nowMs, spaces: action.spaces, line: action.line };
      return { ...state, rounds: [...state.rounds, round].slice(-ROUNDS_AVERAGED) };
    }
    case "end":
      return normal ? null : { ...INITIAL_STATE, clearedAtMs: nowMs, clearedUntilMs: slotEndMs };
  }
}

/** What reception's state puts on the website now, or null to show the model. */
export function liveOverride(state: ReceptionState, nowMs: number): LiveOverride | null {
  if (state.mode === "rounds") return roundOverride(state.rounds, nowMs);
  if (state.clearedAtMs !== null && state.clearedUntilMs !== null && nowMs < state.clearedUntilMs) {
    return { minutes: 0, underFifteen: false, updatedMs: state.clearedAtMs, untilMs: state.clearedUntilMs };
  }
  return null;
}

/** Pre-filled line count: the last count minus the spaces just released. */
export function suggestedLine(state: ReceptionState, spaces: Spaces): number {
  const last = latestFirst(state.rounds)[0];
  return last ? Math.max(0, last.line - spaces) : 0;
}

/**
 * Whether reception has said the website is right for the current hour, and how long ago.
 * Null when not confirmed: nobody has tapped Looks right since the hour began, or the wait was changed.
 */
export function confirmation(
  state: ReceptionState,
  slotStartMs: number,
  nowMs: number,
): { confirmedAtMs: number; minutesAgo: number } | null {
  const at = state.confirmedAtMs;
  if (at === undefined || at === null || at < slotStartMs || at > nowMs) return null;
  return { confirmedAtMs: at, minutesAgo: Math.floor((nowMs - at) / MINUTE_MS) };
}

const ENTRY_LABELS: Record<Exclude<ReceptionRecord["action"], "round">, string> = {
  confirm: "Looks right",
  clear: "Cleared the wait",
  start: "Started wait times",
  end: "Queue's gone: back to normal",
};

/** One line for the dashboard's list of today's entries. */
export function describeEntry(record: ReceptionRecord): string {
  const text =
    record.action === "round"
      ? `${record.spaces} spaces, ${record.line} waiting → ${formatWait({
          minutes: record.publishedMinutes ?? 0,
          source: "live",
          plus: false,
          underFifteen: record.line === 0 && (record.spaces ?? 0) > 0,
        })}`
      : ENTRY_LABELS[record.action];
  return record.outsideHours ? `${text} (test, pool closed)` : text;
}

/** Today's entries, newest first. */
export function todaysEntries(records: ReceptionRecord[], ymd: string, limit: number): ReceptionRecord[] {
  return records
    .filter((record) => record.ymd === ymd)
    .sort((a, b) => b.atMs - a.atMs)
    .slice(0, limit);
}
