import { aucklandNow, formatTime } from "@/lib/time";
import type { NowStatus } from "@/lib/timeline";
import { formatWait, type WaitBand, type WaitEstimate, type WaitSource } from "@/lib/waitSources";

export const BAND_CLASSES: Record<WaitBand, string> = {
  none: "bg-band-none text-band-none-ink",
  short: "bg-band-short text-band-short-ink",
  medium: "bg-band-medium text-band-medium-ink",
  long: "bg-band-long text-band-long-ink",
};

const SOURCE_LABELS: Record<WaitSource, string> = {
  live: "Updated by reception",
  model: "Predicted",
  table: "Staff estimate",
};

/** "Updated by reception at 2:40pm" for a live wait, otherwise where the estimate came from. */
export function sourceLabel(wait: WaitEstimate): string {
  const label = SOURCE_LABELS[wait.source];
  if (wait.source !== "live" || wait.updatedMs === undefined) return label;
  return `${label} at ${formatTime(aucklandNow(new Date(wait.updatedMs)).minutes)}`;
}

interface NowCardProps {
  /** null until the browser clock is known. */
  status: NowStatus | null;
  /** "now", "at 3pm" or "on Sat 3 Oct at 3pm". */
  arrivalLabel: string;
  /** Set when the card shows a chosen time; the card then offers a way back. */
  reset: { label: string; onReset: () => void } | null;
}

export function NowCard({ status, arrivalLabel, reset }: NowCardProps) {
  return (
    <section
      id="now-card"
      aria-labelledby="now-heading"
      className="scroll-mt-4 rounded-2xl border border-line bg-surface p-5"
    >
      <h2 id="now-heading" className="text-sm font-medium text-muted">
        Estimated wait if you arrive {arrivalLabel}
      </h2>
      <div className="mt-1 min-h-28" aria-live="polite">
        {status === null && <p className="text-2xl font-semibold text-muted">Checking the time…</p>}

        {status?.kind === "closed" && <p className="text-2xl font-semibold leading-snug">{status.message}</p>}

        {status?.kind === "open" && (
          <>
            <p className="text-6xl font-bold leading-none tracking-tight">{formatWait(status.wait)}</p>
            <p className="mt-2 text-lg">
              {status.wait.minutes === 0 && !status.wait.underFifteen
                ? "No wait expected. You should get straight in."
                : status.pastClose
                  ? "Unlikely to get in before close."
                  : `In by about ${formatTime(status.inBy)}.`}
            </p>
            <p className="mt-2 text-sm text-muted">{sourceLabel(status.wait)}</p>
          </>
        )}
      </div>
      {reset && (
        <button
          type="button"
          onClick={reset.onReset}
          className="mt-3 cursor-pointer rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-accent"
        >
          {reset.label}
        </button>
      )}
    </section>
  );
}
