"use client";

import { useActionState, useEffect, useState } from "react";
import { act, logout, type ActState } from "@/app/admin/actions";
import { sourceLabel } from "@/components/NowCard";
import {
  confirmation,
  ROUND_MINUTES,
  roundOverride,
  SPACES,
  suggestedLine,
  type ReceptionState,
  type Spaces,
} from "@/lib/reception";
import { aucklandNow, formatTime } from "@/lib/time";
import type { NowStatus } from "@/lib/timeline";
import { formatWait, liveEstimate, roundWait, type LiveOverride, type WaitEstimate } from "@/lib/waitSources";

const BUTTON = "min-h-14 cursor-pointer rounded-xl px-4 text-lg font-semibold disabled:cursor-default disabled:opacity-50";
const PRIMARY = `${BUTTON} bg-accent text-background`;
const SECONDARY = `${BUTTON} border border-line bg-surface`;
const CAPACITY = `${BUTTON} bg-band-long text-band-long-ink`;
const MAX_LINE = 300;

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

interface ReceptionDashboardProps {
  status: NowStatus;
  /** Reception's own wait, if any; shown even while the pool is closed. */
  live: LiveOverride | null;
  state: ReceptionState;
  /** When the server rendered this; used for the wait preview. */
  nowMs: number;
  /** Start of the hour on the website; a Looks right confirmation lasts until it ends. */
  slotStartMs: number;
  /** The database could not be read, so reception's saved state is unknown. */
  storeError: boolean;
}

const TICK_MS = 15_000;

/** A tick box showing whether reception has confirmed the website this hour, with a timer since. */
function ConfirmationStatus({ state, slotStartMs, nowMs }: { state: ReceptionState; slotStartMs: number; nowMs: number }) {
  const [clientNow, setClientNow] = useState(nowMs);
  useEffect(() => {
    const timer = setInterval(() => setClientNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  // The server time moves forward on every save, so a fresh confirmation never reads as "in the future".
  const confirmed = confirmation(state, slotStartMs, Math.max(clientNow, nowMs));

  return confirmed ? (
    <p
      role="status"
      className="flex items-center gap-3 rounded-xl border border-band-none-ink/30 bg-band-none px-4 py-3 text-band-none-ink"
    >
      <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-band-none-ink text-lg font-bold text-band-none">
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
    <p role="status" className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-muted">
      <span aria-hidden="true" className="h-7 w-7 shrink-0 rounded-md border-2 border-muted" />
      Not confirmed this hour
    </p>
  );
}

export function ReceptionDashboard({ status, live, state, nowMs, slotStartMs, storeError }: ReceptionDashboardProps) {
  const [result, formAction, pending] = useActionState<ActState, FormData>(act, null);
  const lastRound = state.rounds.at(-1);
  // While closed the website shows "Closed", but reception's numbers still work out a wait to try.
  const shown: WaitEstimate | null = status.kind === "open" ? status.wait : live && liveEstimate(live);
  const nextHeadcount = state.mode === "rounds" && (
    <p className="mt-2 text-sm">
      Next headcount about{" "}
      <span className="font-semibold">{lastRound ? clockTime(lastRound.atMs + ROUND_MINUTES * 60_000) : "now"}</span>
    </p>
  );

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Reception</h1>
        <form action={logout}>
          <button type="submit" className="cursor-pointer text-sm text-muted underline">
            Log out
          </button>
        </form>
      </header>

      {storeError && (
        <p role="alert" className="rounded-xl border border-notice-line bg-notice p-3 text-sm text-notice-ink">
          Can&apos;t reach the database right now. The website is showing the model&apos;s estimate. Try again in a minute.
        </p>
      )}

      <section className="rounded-2xl border border-line bg-surface p-5">
        {status.kind === "closed" ? (
          <>
            <p className="text-sm text-muted">Website is showing</p>
            <p className="text-2xl font-semibold">{status.message}</p>
            <p className="mt-3 text-sm text-muted">
              The pool is closed, so you can try the buttons here. Reception&apos;s wait only shows on the website during
              opening hours, and entries made while closed are not used to train the model.
            </p>
            {shown && (
              <p className="mt-3">
                <span className="text-sm text-muted">Reception&apos;s wait: </span>
                <span className="text-2xl font-bold">{formatWait(shown)}</span>
              </p>
            )}
            {nextHeadcount}
          </>
        ) : (
          <>
            <p className="text-sm text-muted">Website is showing</p>
            <p className="text-5xl font-bold leading-tight">{formatWait(status.wait)}</p>
            <p className="text-sm text-muted">{sourceLabel(status.wait)}</p>
            {nextHeadcount}
          </>
        )}
      </section>

      {state.mode === "normal" ? (
        <form action={formAction} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <button type="submit" name="kind" value="confirm" disabled={pending} className={PRIMARY}>
              ✓ Looks right
            </button>
            {shown && (shown.minutes > 0 || shown.underFifteen) ? (
              <button type="submit" name="kind" value="clear" disabled={pending} className={SECONDARY}>
                ✕ Clear wait
              </button>
            ) : (
              <span />
            )}
          </div>
          <ConfirmationStatus state={state} slotStartMs={slotStartMs} nowMs={nowMs} />
          <button type="submit" name="kind" value="start" disabled={pending} className={CAPACITY}>
            We&apos;re at capacity: start wait times
          </button>
          <p className="text-sm text-muted">Nothing to do while it&apos;s quiet. Only tap if the website is wrong.</p>
        </form>
      ) : (
        <RoundForm
          key={lastRound?.atMs ?? "first"}
          state={state}
          nowMs={nowMs}
          formAction={formAction}
          pending={pending}
        />
      )}

      <p className="min-h-6 text-sm" aria-live="polite">
        {result && !result.ok && <span className="text-band-long-ink">{result.error}</span>}
        {result?.ok && <span className="text-muted">{SAVED_MESSAGES[result.action]}</span>}
      </p>
    </main>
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
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
        <fieldset>
          <legend className="text-base font-semibold">Spaces from lifeguards</legend>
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
                <span className="flex min-h-14 items-center justify-center rounded-xl border border-line text-lg font-semibold peer-checked:border-accent peer-checked:bg-accent peer-checked:text-background peer-focus-visible:outline-2">
                  {value}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="line" className="text-base font-semibold">
            People waiting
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
              : "Count the line and enter it."}
          </p>
        </div>

        <button type="submit" name="kind" value="round" disabled={pending || spaces === null} className={PRIMARY}>
          {previewText ? `Update wait time → ${previewText}` : "Tap the spaces first"}
        </button>
      </form>

      <form action={formAction}>
        <button type="submit" name="kind" value="end" disabled={pending} className={`${SECONDARY} w-full`}>
          Queue&apos;s gone: back to normal
        </button>
      </form>
    </div>
  );
}
