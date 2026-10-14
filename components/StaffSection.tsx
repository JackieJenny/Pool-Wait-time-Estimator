import { formatTime } from "@/lib/time";
import { staffSummary, type DayTimeline, type TimelineRow } from "@/lib/timeline";
import { PeopleChart } from "./PeopleChart";

// Round the chart's people axis up to this step.
const SCALE_STEP = 20;
// The chart always shows the 4-lifeguard level.
const FOUR_LIFEGUARDS_COVER = 150;

/** "120–140", or just "120" when the pool is full all hour. */
function range(low: number, high: number): string {
  return low === high ? String(low) : `${low}–${high}`;
}

function timesList(starts: number[]): string {
  return starts.map(formatTime).join(", ");
}

function SummaryTile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-0.5 text-lg font-semibold leading-tight tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs text-muted">{detail}</p>
    </div>
  );
}

function DetailTable({ rows }: { rows: TimelineRow[] }) {
  return (
    <div className="mt-4 overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[40rem] border-collapse whitespace-nowrap text-left text-xs tabular-nums">
        <caption className="sr-only">People, capacity and lifeguards by time</caption>
        <thead className="bg-background text-muted">
          <tr>
            <th scope="col" className="px-2 py-2 font-medium">Time</th>
            <th scope="col" className="px-2 py-2 font-medium">In pool</th>
            <th scope="col" className="px-2 py-2 font-medium">Demand</th>
            <th scope="col" className="px-2 py-2 font-medium">Predicted</th>
            <th scope="col" className="px-2 py-2 font-medium">Capacity</th>
            <th scope="col" className="px-2 py-2 font-medium">Max</th>
            <th scope="col" className="px-2 py-2 font-medium">Load</th>
            <th scope="col" className="px-2 py-2 font-medium">Lifeguards</th>
            <th scope="col" className="px-2 py-2 font-medium">Notes</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { low, high } = row.people;
            const loadPeople = row.predictedPeople ?? Math.round((low + high) / 2);
            const load = Math.round((loadPeople / row.capacity) * 100);
            const { expected, max, leisure } = row.lifeguards;
            const extra = max - expected;
            const notes = [
              ...(row.atCapacity ? [`Capacity called (demand up to ${row.demand.high})`] : []),
              ...(row.atCapacity && row.maxCapacity > row.capacity
                ? [`Up to ${row.maxCapacity} with ${extra} more lifeguard${extra > 1 ? "s" : ""}`]
                : []),
              ...row.notes,
            ];
            return (
              <tr key={row.start} className="border-t border-line">
                <th scope="row" className="px-2 py-1.5 font-medium">{row.label}</th>
                <td className="px-2 py-1.5 font-semibold">{range(low, high)}</td>
                <td className="px-2 py-1.5 text-muted">{range(row.demand.low, row.demand.high)}</td>
                <td className="px-2 py-1.5 font-semibold">{row.predictedPeople ?? "–"}</td>
                <td className="px-2 py-1.5">{row.capacity}</td>
                <td className="px-2 py-1.5">{row.maxCapacity}</td>
                <td className={`px-2 py-1.5 ${load >= 100 ? "font-semibold text-band-long-ink" : ""}`}>{load}%</td>
                <td className="px-2 py-1.5">
                  {leisure} of {expected}
                  {extra > 0 && <span className="text-muted"> (max {max})</span>}
                </td>
                <td className={`min-w-56 whitespace-normal px-2 py-1.5 ${row.atCapacity ? "text-band-long-ink" : "text-muted"}`}>
                  {notes.join(" · ")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Internal view of customer numbers for staff, shown on the public page for the demo. */
export function StaffSection({ timeline }: { timeline: DayTimeline }) {
  const summary = staffSummary(timeline);
  if (!summary) return null;
  const { rows } = timeline;

  const largest = Math.max(
    ...rows.map((row) => Math.max(row.people.high, row.maxCapacity, row.predictedPeople ?? 0)),
    FOUR_LIFEGUARDS_COVER,
  );
  const scaleMax = Math.ceil((largest + 1) / SCALE_STEP) * SCALE_STEP;
  const capacities = [...new Set(rows.map((row) => row.capacity))].sort((a, b) => a - b);

  return (
    <details className="rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 font-medium">
        Staff view: customer numbers
        <span className="rounded-full bg-foreground px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-surface">
          Internal
        </span>
      </summary>

      <div className="border-t border-line px-4 py-3">
        <p className="text-sm text-muted">For staff. Shown here for the demo.</p>
        <p className="mt-1 text-xs text-muted">
          Staff estimates come from the shift notes, not head counts, and never go above capacity because lifeguards
          call capacity. Capacity comes from the lifeguard roster. Predicted counts come from the demo model trained on
          synthetic data.
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <SummaryTile
            label="Busiest (in pool)"
            value={range(summary.peak.low, summary.peak.high)}
            detail={timesList(summary.peak.starts)}
          />
          <SummaryTile
            label="Predicted peak"
            value={summary.predictedPeak ? String(summary.predictedPeak.people) : "–"}
            detail={summary.predictedPeak ? formatTime(summary.predictedPeak.start) : "Model not loaded"}
          />
          <SummaryTile
            label="Capacity called"
            value={summary.atCapacity.length === 0 ? "None" : `${summary.atCapacity.length} slot${summary.atCapacity.length > 1 ? "s" : ""}`}
            detail={
              summary.atCapacity.length === 0 ? `Capacity ${capacities.join(" / ")}` : timesList(summary.atCapacity)
            }
          />
          <SummaryTile
            label="Quietest"
            value={range(summary.quietest.low, summary.quietest.high)}
            detail={formatTime(summary.quietest.start)}
          />
        </div>

        <PeopleChart rows={rows} scaleMax={scaleMax} />
        <DetailTable rows={rows} />

        <p className="mt-3 text-xs text-muted">
          Demand is the staff estimate as written; anything above capacity becomes the queue. Load is the predicted
          count against that slot&apos;s capacity. Lifeguards shows how many are in the Leisure pool out of those on duty:
          one is in the Programmes pool while it is open.
        </p>
      </div>
    </details>
  );
}
