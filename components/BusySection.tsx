import type { DayTimeline } from "@/lib/timeline";

const SCALE_STEP = 20;

/** Secondary information: how many people are usually in the pool. Collapsed by default. */
export function BusySection({ timeline }: { timeline: DayTimeline }) {
  const { day, rows } = timeline;
  if (day.closed || rows.length === 0) return null;

  // Staff ranges can run a little past capacity, so the scale covers whichever is larger.
  const busiest = Math.max(day.capacity, ...rows.map((row) => row.people.high));
  const scaleMax = Math.ceil(busiest / SCALE_STEP) * SCALE_STEP;
  const percent = (people: number) => `${(people / scaleMax) * 100}%`;

  return (
    <details className="rounded-xl border border-line bg-surface">
      <summary className="cursor-pointer px-4 py-3 font-medium">How busy is it?</summary>
      <div className="border-t border-line px-4 py-3">
        <p className="text-sm text-muted">
          Usual number of people in the pool, from staff estimates. The solid part of each bar is the usual range.
        </p>

        <ul className="mt-3 flex flex-col gap-1.5" aria-label="Usual number of people by time">
          {rows.map((row) => {
            const { low, high } = row.people;
            return (
              <li
                key={row.start}
                className="grid grid-cols-[3.25rem_1fr_4.25rem] items-center gap-2 text-sm"
                title={`${row.label}: usually ${low}–${high} people (capacity ${day.capacity})`}
              >
                <span className="tabular-nums">{row.label}</span>
                <span className="relative block h-5" aria-hidden="true">
                  <span className="absolute inset-y-1 left-0 rounded-r bg-accent/25" style={{ width: percent(high) }} />
                  <span
                    className="absolute inset-y-1 min-w-1 rounded bg-accent"
                    style={{ left: percent(low), width: percent(high - low) }}
                  />
                  <span
                    className="absolute inset-y-0 border-l border-dashed border-muted"
                    style={{ left: percent(day.capacity) }}
                  />
                </span>
                <span className="text-right tabular-nums text-muted">
                  {low}–{high}
                </span>
              </li>
            );
          })}
        </ul>

        <p className="mt-3 flex items-center gap-2 text-xs text-muted">
          <span aria-hidden="true" className="inline-block h-4 border-l border-dashed border-muted" />
          Capacity: {day.capacity} people
        </p>
      </div>
    </details>
  );
}
