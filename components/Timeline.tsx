import { formatTime } from "@/lib/time";
import type { DayTimeline, Tag } from "@/lib/timeline";
import { formatWait } from "@/lib/waitSources";
import { BAND_CLASSES } from "./NowCard";

const TAG_LABELS: Record<Tag, string> = {
  adults: "Adults only",
  rock: "Rock wall open",
  class: "Aqua class",
};

interface TimelineProps {
  timeline: DayTimeline;
  /** Set only when the timeline is today's; rows that have ended are hidden. */
  nowMinutes: number | null;
  /** Marks the row under way: "Now", or "Demo time" in demo mode. */
  nowLabel: string;
  /** Start of the chosen slot, if any. */
  pickedStart: number | null;
  onPick: (start: number) => void;
}

export function Timeline({ timeline, nowMinutes, nowLabel, pickedStart, onPick }: TimelineProps) {
  const { day } = timeline;

  if (day.closed) {
    return <p className="rounded-xl border border-line bg-surface p-4">{day.closedMessage}</p>;
  }

  const rows = nowMinutes === null ? timeline.rows : timeline.rows.filter((row) => row.end > nowMinutes);

  return (
    <div className="flex flex-col gap-2">
      {day.earlyClose && (
        <p className="rounded-xl border border-line bg-surface px-3 py-2 text-sm">
          Closes early at {formatTime(day.close)} for lifeguard training.
        </p>
      )}

      {rows.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface p-4">No more sessions today.</p>
      ) : (
        <ol className="overflow-hidden rounded-xl border border-line bg-surface">
          {rows.map((row) => {
            const isCurrent = nowMinutes !== null && nowMinutes >= row.start;
            const isPicked = pickedStart === row.start;
            const notes = row.tags.map((tag) => TAG_LABELS[tag]);
            if (row.pastClose) notes.push("May not get in before close");

            return (
              <li key={row.start} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  aria-pressed={isPicked}
                  onClick={() => onPick(row.start)}
                  className={`flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left ${
                    isPicked ? "bg-accent/10" : ""
                  }`}
                >
                  <span className="block w-16 shrink-0">
                    <span className="block font-medium tabular-nums">{row.label}</span>
                    {isCurrent && <span className="block text-xs font-semibold text-accent">{nowLabel}</span>}
                  </span>
                  <span
                    className={`block w-24 shrink-0 rounded-lg px-2 py-1 text-center text-sm font-semibold ${BAND_CLASSES[row.band]}`}
                  >
                    {formatWait(row.wait)}
                  </span>
                  <span className="block min-w-0 text-xs text-muted">{notes.join(" · ")}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
