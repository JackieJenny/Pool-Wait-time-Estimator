import type { DayTimeline } from "@/lib/timeline";

/** Secondary information: how many people are usually in the pool. Collapsed by default. */
export function BusySection({ timeline }: { timeline: DayTimeline }) {
  const { day, rows } = timeline;
  if (day.closed) return null;

  return (
    <details className="rounded-xl border border-line bg-surface">
      <summary className="cursor-pointer px-4 py-3 font-medium">How busy is it?</summary>
      <div className="border-t border-line px-4 py-3">
        <p className="text-sm text-muted">
          Usual number of people in the pool, from staff estimates. Capacity {day.capacity}.
        </p>
        <ul className="mt-2 text-sm">
          {rows.map((row) => (
            <li key={row.start} className="flex justify-between border-b border-line py-1.5 last:border-b-0">
              <span className="tabular-nums">{row.label}</span>
              <span className="tabular-nums">
                {row.people.low}–{row.people.high} people
              </span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
