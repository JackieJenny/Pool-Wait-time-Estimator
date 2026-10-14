import type { DayTimeline } from "@/lib/timeline";
import { formatWait, type WaitBand } from "@/lib/waitSources";

const BAR_CLASSES: Record<WaitBand, string> = {
  none: "bg-bar-none",
  short: "bg-bar-short",
  medium: "bg-bar-medium",
  long: "bg-bar-long",
};

// The scale always reaches an hour, so a quiet day looks quiet.
const MIN_SCALE_MINUTES = 60;
// A no-wait slot still gets a short bar, so it reads as "open, no wait" and not as missing.
const MIN_BAR_PERCENT = 6;

interface DayStripProps {
  timeline: DayTimeline;
  /** Set only when the timeline is today's. Slots that have ended are dimmed and cannot be chosen. */
  nowMinutes: number | null;
  /** Start of the chosen slot, if any. */
  pickedStart: number | null;
  onPick: (start: number) => void;
}

/** The shape of the day at a glance: one bar per time slot, taller for a longer wait. */
export function DayStrip({ timeline, nowMinutes, pickedStart, onPick }: DayStripProps) {
  const { rows } = timeline;
  if (rows.length === 0) return null;

  const scaleMax = Math.max(MIN_SCALE_MINUTES, ...rows.map((row) => row.wait.minutes));

  return (
    <div className="rounded-xl border border-line bg-surface px-3 pb-2 pt-3">
      <div role="group" aria-label="Wait by time of day. Choose a time." className="flex items-end gap-1">
        {rows.map((row) => {
          const ended = nowMinutes !== null && row.end <= nowMinutes;
          const isCurrent = nowMinutes !== null && !ended && nowMinutes >= row.start;
          const isPicked = pickedStart === row.start;
          const height = Math.max(MIN_BAR_PERCENT, (row.wait.minutes / scaleMax) * 100);
          // "5:30am" -> "5:30", "12pm" -> "12": the full time is in the list below.
          const shortLabel = row.label.replace(/[ap]m$/, "");

          return (
            <button
              key={row.start}
              type="button"
              disabled={ended}
              aria-pressed={isPicked}
              aria-label={`${row.label}: ${formatWait(row.wait)}${isCurrent ? ", now" : ""}`}
              title={`${row.label}: ${formatWait(row.wait)}`}
              onClick={() => onPick(row.start)}
              className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-md pt-1 ${
                isPicked ? "bg-accent/15" : ""
              } ${ended ? "opacity-35" : "cursor-pointer"}`}
            >
              <span className="flex h-16 w-full items-end justify-center lg:h-24">
                <span className={`w-full max-w-3.5 rounded-t lg:max-w-7 ${BAR_CLASSES[row.band]}`} style={{ height: `${height}%` }} />
              </span>
              <span
                className={`text-[10px] leading-none tabular-nums lg:text-xs ${
                  isCurrent || isPicked ? "font-bold text-accent" : "text-muted"
                }`}
              >
                {shortLabel}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted">Taller bar, longer wait. Tap a time to see it at the top.</p>
    </div>
  );
}
