"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { act, logout, type ActState } from "@/app/admin/actions";
import { sourceLabel } from "@/components/NowCard";
import {
  confirmation,
  describeEntry,
  ROUND_MINUTES,
  roundOverride,
  SPACES,
  suggestedLine,
  type ReceptionState,
  type Spaces,
} from "@/lib/reception";
import type { ReceptionRecord } from "@/lib/store";
import { aucklandNow, dayParts, formatTime } from "@/lib/time";
import type { NowStatus } from "@/lib/timeline";
import { formatWait, liveEstimate, roundWait, type LiveOverride, type WaitEstimate } from "@/lib/waitSources";

const BUTTON =
  "cursor-pointer rounded-xl font-semibold transition hover:brightness-95 disabled:cursor-default disabled:opacity-50 disabled:hover:brightness-100";
const PRIMARY = `${BUTTON} min-h-14 px-5 text-lg bg-accent text-background`;
const SECONDARY = `${BUTTON} min-h-14 px-5 text-lg border border-line bg-surface`;
const CARD = "rounded-2xl border border-line bg-surface p-5 lg:p-6";
const MAX_LINE = 300;
const TICK_MS = 15_000;

const SAVED_MESSAGES: Record<string, string> = {
  confirm: "Thanks. Noted that the website was right.",
  clear: "Cleared. The website shows no wait.",
  start: "Wait times started. Enter the spaces and people waiting after each headcount.",
  round: "Saved. The website is updated.",
  end: "Back to normal. The website shows no wait.",
};

function clockTime(ms: number): string {
  return formatTime(aucklandNow(new Date(ms)).minutes);
}

/** The current time, ticking. Never behind the server's render time, which moves on every save. */
function useNow(serverNowMs: number): number {
  const [clientNow, setClientNow] = useState(serverNowMs);
  useEffect(() => {
    const timer = setInterval(() => setClientNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return Math.max(clientNow, serverNowMs);
}

interface ReceptionDashboardProps {
  status: NowStatus;
  /** Reception's own wait, if any; shown even while the pool is closed. */
  live: LiveOverride | null;
  state: ReceptionState;
  /** When the server rendered this; used for the wait preview. */
  nowMs: number;
  /** Start of the hour on the website; a Looks right confirmation lasts until it ends. */
  slotStartMs: number;
  /** Today's entries, newest first. */
  entries: ReceptionRecord[];
  /** The database could not be read, so reception's saved state is unknown. */
  storeError: boolean;
}

export function ReceptionDashboard({
  status,
  live,
  state,
  nowMs,
  slotStartMs,
  entries,
  storeError,
}: ReceptionDashboardProps) {
  const [result, formAction, pending] = useActionState<ActState, FormData>(act, null);
  const now = useNow(nowMs);
  const today = dayParts(aucklandNow(new Date(now)).ymd);
  const lastRound = state.rounds.at(-1);
  // While closed the website shows "Closed", but reception's numbers still work out a wait to try.
  const shown: WaitEstimate | null = status.kind === "open" ? status.wait : live && liveEstimate(live);
  const canClear = shown !== null && (shown.minutes > 0 || shown.underFifteen === true);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 lg:px-8 lg:py-8">
      <header className="flex items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <p className="text-sm text-muted">Albany Pools</p>
          <h1 className="text-2xl font-semibold">Reception dashboard</h1>
        </div>
        <div className="flex items-center gap-5">
          <p className="text-right">
            <span className="block text-2xl font-semibold tabular-nums">{clockTime(now)}</span>
            <span className="block text-xs text-muted">
              {today.weekday} {today.date}
            </span>
          </p>
          <form action={logout}>
            <button type="submit" className={`${BUTTON} border border-line px-3 py-2 text-sm`}>
              Log out
            </button>
          </form>
        </div>
      </header>

      {storeError && (
        <p role="alert" className="mt-4 rounded-xl border border-notice-line bg-notice p-3 text-sm text-notice-ink">
          Can&apos;t reach the database right now. The website is showing the model&apos;s estimate. Try again in a minute.
        </p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-8">
          <section className={CARD} aria-labelledby="website-heading">
            <h2 id="website-heading" className="text-sm font-medium text-muted">
              Website is showing
            </h2>
            {status.kind === "closed" ? (
              <>
                <p className="mt-1 text-2xl font-semibold">{status.message}</p>
                <p className="mt-3 text-sm text-muted">
                  The pool is closed, so you can try the buttons. Reception&apos;s wait only shows on the website during
                  opening hours, and entries made while closed are not used to train the model.
                </p>
                {shown && (
                  <p className="mt-3">
                    <span className="text-sm text-muted">Reception&apos;s wait: </span>
                    <span className="text-2xl font-bold">{formatWait(shown)}</span>
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="mt-1 text-6xl font-bold leading-tight tracking-tight">{formatWait(status.wait)}</p>
                <p className="text-sm text-muted">{sourceLabel(status.wait)}</p>
              </>
            )}
            {state.mode === "rounds" && (
              <p className="mt-4 rounded-lg bg-background px-3 py-2 text-sm">
                Next headcount about{" "}
                <span className="font-semibold">
                  {lastRound ? clockTime(lastRound.atMs + ROUND_MINUTES * 60_000) : "now"}
                </span>
              </p>
            )}
          </section>

          {state.mode === "normal" && <ConfirmationStatus state={state} slotStartMs={slotStartMs} now={now} />}

          <EntriesList entries={entries} />
        </aside>

        <section className={CARD} aria-labelledby="actions-heading">
          {state.mode === "normal" ? (
            <>
              <h2 id="actions-heading" className="text-lg font-semibold">
                Is the website right?
              </h2>
              <p className="mt-1 text-sm text-muted">
                Nothing to do while it&apos;s quiet. Only use these if something has changed.
              </p>
              <form action={formAction} className="mt-5 flex flex-col gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <ActionButton value="confirm" pending={pending} tone="primary" title="✓ Looks right">
                    The website matches what&apos;s happening.
                  </ActionButton>
                  <ActionButton
                    value="clear"
                    pending={pending || !canClear}
                    tone="secondary"
                    title="✕ Clear wait"
                  >
                    {canClear ? "There's no line, but the website shows a wait." : "Nothing to clear: no wait showing."}
                  </ActionButton>
                </div>
                <ActionButton value="start" pending={pending} tone="capacity" title="We're at capacity: start wait times">
                  The pool is full and people are waiting to get in.
                </ActionButton>
              </form>
            </>
          ) : (
            <>
              <h2 id="actions-heading" className="text-lg font-semibold">
                After each lifeguard headcount
              </h2>
              <p className="mt-1 text-sm text-muted">
                Tap the spaces the lifeguards gave, check how many people are waiting, then update the wait time.
              </p>
              <RoundForm
                key={lastRound?.atMs ?? "first"}
                state={state}
                nowMs={nowMs}
                formAction={formAction}
                pending={pending}
              />
            </>
          )}

          <p className="mt-4 min-h-6 text-sm" aria-live="polite">
            {result && !result.ok && <span className="text-band-long-ink">{result.error}</span>}
            {result?.ok && <span className="text-muted">{SAVED_MESSAGES[result.action]}</span>}
          </p>
        </section>
      </div>
    </main>
  );
}

const TONES = {
  primary: "bg-accent text-background",
  secondary: "border border-line bg-background",
  capacity: "bg-band-long text-band-long-ink",
};

/** A large button with a line saying when to use it. */
function ActionButton({
  value,
  pending,
  tone,
  title,
  children,
}: {
  value: string;
  pending: boolean;
  tone: keyof typeof TONES;
  title: string;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      name="kind"
      value={value}
      disabled={pending}
      className={`${BUTTON} ${TONES[tone]} flex min-h-20 flex-col items-start justify-center gap-0.5 px-5 py-3 text-left`}
    >
      <span className="text-lg">{title}</span>
      <span className="text-sm font-normal opacity-85">{children}</span>
    </button>
  );
}

/** A tick box showing whether reception has confirmed the website this hour, with a timer since. */
function ConfirmationStatus({ state, slotStartMs, now }: { state: ReceptionState; slotStartMs: number; now: number }) {
  const confirmed = confirmation(state, slotStartMs, now);

  return confirmed ? (
    <p
      role="status"
      className="flex items-center gap-3 rounded-2xl border border-band-none-ink/30 bg-band-none px-5 py-4 text-band-none-ink"
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-band-none-ink text-lg font-bold text-band-none"
      >
        ✓
      </span>
      <span>
        <span className="font-semibold">Confirmed at {clockTime(confirmed.confirmedAtMs)}</span>
        <span className="tabular-nums">
          {" "}
          · {confirmed.minutesAgo === 0 ? "just now" : `${confirmed.minutesAgo} min ago`}
        </span>
      </span>
    </p>
  ) : (
    <p role="status" className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-4 text-muted">
      <span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-md border-2 border-muted" />
      Not confirmed this hour
    </p>
  );
}

function EntriesList({ entries }: { entries: ReceptionRecord[] }) {
  return (
    <section className={CARD} aria-labelledby="entries-heading">
      <h2 id="entries-heading" className="text-sm font-medium text-muted">
        Today&apos;s entries
      </h2>
      {entries.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Nothing entered yet today.</p>
      ) : (
        <ol className="mt-2 divide-y divide-line text-sm">
          {entries.map((entry) => (
            <li key={entry.atMs} className="flex gap-3 py-2">
              <span className="w-16 shrink-0 tabular-nums text-muted">{clockTime(entry.atMs)}</span>
              <span>{describeEntry(entry)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

interface RoundFormProps {
  state: ReceptionState;
  nowMs: number;
  formAction: (formData: FormData) => void;
  pending: boolean;
}

/** One headcount: the spaces the lifeguards gave and the people still waiting. */
function RoundForm({ state, nowMs, formAction, pending }: RoundFormProps) {
  const [spaces, setSpaces] = useState<Spaces | null>(null);
  const [typedLine, setTypedLine] = useState<number | null>(null);
  const line = typedLine ?? (spaces === null ? 0 : suggestedLine(state, spaces));
  const preview = spaces === null ? null : roundOverride([...state.rounds, { atMs: nowMs, spaces, line }], nowMs);
  const previewText =
    preview &&
    formatWait({ minutes: roundWait(preview.minutes), source: "live", plus: false, underFifteen: preview.underFifteen });

  return (
    <div className="mt-5 flex flex-col gap-5">
      <form action={formAction} className="flex flex-col gap-5">
        <fieldset>
          <legend className="text-base font-semibold">1. Spaces from lifeguards</legend>
          <div className="mt-2 grid grid-cols-6 gap-2">
            {SPACES.map((value) => (
              <label key={value} className="cursor-pointer">
                <input
                  type="radio"
                  name="spaces"
                  value={value}
                  checked={spaces === value}
                  onChange={() => setSpaces(value)}
                  className="peer sr-only"
                />
                <span className="flex min-h-14 items-center justify-center rounded-xl border border-line bg-background text-xl font-semibold transition hover:border-accent peer-checked:border-accent peer-checked:bg-accent peer-checked:text-background peer-focus-visible:outline-2">
                  {value}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="line" className="text-base font-semibold">
            2. People waiting
          </label>
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTypedLine(Math.max(0, line - 5))}
              className={SECONDARY}
              aria-label="5 fewer"
            >
              −5
            </button>
            <input
              id="line"
              name="line"
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_LINE}
              required
              value={line}
              onChange={(event) =>
                setTypedLine(Math.min(MAX_LINE, Math.max(0, Math.floor(Number(event.target.value) || 0))))
              }
              className="min-h-14 w-full min-w-0 rounded-xl border border-line bg-background text-center text-3xl font-bold tabular-nums"
            />
            <button
              type="button"
              onClick={() => setTypedLine(Math.min(MAX_LINE, line + 5))}
              className={SECONDARY}
              aria-label="5 more"
            >
              +5
            </button>
          </div>
          <p className="mt-1 text-center text-xs text-muted">
            {typedLine === null && state.rounds.length > 0
              ? "Filled in from the last count. Change it if it's different."
              : "Count the line and type it in, or use −5 and +5."}
          </p>
        </div>

        <button type="submit" name="kind" value="round" disabled={pending || spaces === null} className={PRIMARY}>
          {previewText ? `3. Update wait time → ${previewText}` : "Tap the spaces first"}
        </button>
      </form>

      <form action={formAction} className="border-t border-line pt-5">
        <button type="submit" name="kind" value="end" disabled={pending} className={`${SECONDARY} w-full`}>
          Queue&apos;s gone: back to normal
        </button>
      </form>
    </div>
  );
}
