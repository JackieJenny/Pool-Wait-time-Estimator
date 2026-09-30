import { formatTime } from "@/lib/time";
import type { NowStatus } from "@/lib/timeline";
import { formatWait, type WaitBand, type WaitSource } from "@/lib/waitSources";

export const BAND_CLASSES: Record<WaitBand, string> = {
  none: "bg-band-none text-band-none-ink",
  short: "bg-band-short text-band-short-ink",
  medium: "bg-band-medium text-band-medium-ink",
  long: "bg-band-long text-band-long-ink",
};

const SOURCE_LABELS: Record<WaitSource, string> = {
  live: "Set by staff",
  model: "Predicted",
  table: "Staff estimate",
};

interface NowCardProps {
  /** null until the browser clock is known. */
  status: NowStatus | null;
  /** "now", or "at 1pm" in demo mode. */
  arrivalLabel: string;
}

export function NowCard({ status, arrivalLabel }: NowCardProps) {
  return (
    <section aria-labelledby="now-heading" className="rounded-2xl border border-line bg-surface p-5">
      <h2 id="now-heading" className="text-sm font-medium text-muted">
        Estimated wait if you arrive {arrivalLabel}
      </h2>
      <div className="mt-1 min-h-28" aria-live="polite">
        {status === null && <p className="text-2xl font-semibold text-muted">Checking the time…</p>}

        {status?.kind === "closed" && <p className="text-2xl font-semibold leading-snug">{status.message}</p>}

        {status?.kind === "open" && (
          <>
            <p className="text-6xl font-bold leading-none tracking-tight">
              {status.wait.minutes === 0 ? "No wait" : formatWait(status.wait)}
            </p>
            <p className="mt-2 text-lg">
              {status.wait.minutes === 0
                ? "No wait expected. You should get straight in."
                : status.pastClose
                  ? "Unlikely to get in before close."
                  : `In by about ${formatTime(status.inBy)}.`}
            </p>
            <p className="mt-2 text-sm text-muted">{SOURCE_LABELS[status.wait.source]}</p>
          </>
        )}
      </div>
    </section>
  );
}
