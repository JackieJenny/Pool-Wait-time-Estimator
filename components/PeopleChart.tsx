"use client";

import { useState } from "react";
import { formatTime } from "@/lib/time";
import { queueFor, type TimelineRow } from "@/lib/timeline";

const TICK_STEP = 50;

// Chart geometry in SVG units; the SVG scales to the container's width.
const WIDTH = 340;
const HEIGHT = 200;
const PAD = { top: 14, right: 4, bottom: 22, left: 26 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;
const BAR_GAP = 0.2;

function range(low: number, high: number): string {
  return low === high ? String(low) : `${low}–${high}`;
}

/** People shown for an hour: full when capacity is called, else the prediction or the middle of the staff range. */
function peopleFor(row: TimelineRow): number {
  if (row.atCapacity) return row.capacity;
  return row.predictedPeople ?? Math.round((row.people.low + row.people.high) / 2);
}

interface PeopleChartProps {
  rows: TimelineRow[];
  /** Top of the people axis. */
  scaleMax: number;
}

/** How full the Leisure pool is each hour: a bar filled up to its capacity. */
export function PeopleChart({ rows, scaleMax }: PeopleChartProps) {
  const [active, setActive] = useState<number | null>(null);
  if (rows.length === 0) return null;

  const slotW = PLOT_W / rows.length;
  const barW = slotW * (1 - BAR_GAP);
  const barX = (index: number) => PAD.left + index * slotW + (slotW - barW) / 2;
  const y = (people: number) => PAD.top + PLOT_H - (Math.min(people, scaleMax) / scaleMax) * PLOT_H;

  const ticks = Array.from({ length: Math.floor(scaleMax / TICK_STEP) + 1 }, (_, index) => index * TICK_STEP);
  const activeRow = active === null ? null : rows[active];
  const activeQueue = activeRow ? queueFor(activeRow) : null;

  return (
    <figure className="mt-4">
      <figcaption className="text-sm font-medium">Todays Estimation of Pool Fullness</figcaption>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-2 w-full touch-manipulation select-none"
        role="img"
        aria-label="Bar chart of people in the Leisure pool each hour, against that hour's capacity. The table below has the same numbers."
        onMouseLeave={() => setActive(null)}
      >
        {/* People axis: a few recessive gridlines. */}
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-line" strokeWidth={tick === 0 ? 1 : 0.5} />
            <text x={PAD.left - 5} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted text-[9px] tabular-nums">
              {tick}
            </text>
          </g>
        ))}

        {rows.map((row, index) => {
          const people = peopleFor(row);
          const x = barX(index);
          const dimmed = active !== null && active !== index;
          return (
            <g key={row.start} className={dimmed ? "opacity-50" : undefined}>
              {/* Track: this hour's capacity. */}
              <rect x={x} y={y(row.capacity)} width={barW} height={y(0) - y(row.capacity)} rx={2} className="fill-line" />
              {/* Fill: people in the pool. */}
              <rect
                x={x}
                y={y(people)}
                width={barW}
                height={y(0) - y(people)}
                rx={2}
                className={row.atCapacity ? "fill-bar-long" : "fill-accent"}
              />
              <text
                x={x + barW / 2}
                y={y(row.capacity) - 3}
                textAnchor="middle"
                className={`text-[8px] tabular-nums ${row.atCapacity ? "fill-band-long-ink font-semibold" : "fill-muted"}`}
              >
                {people}
              </text>
            </g>
          );
        })}

        {/* Time axis: every other hour so the labels never collide on a phone. */}
        {rows.map((row, index) =>
          index % 2 === 0 ? (
            <text key={row.start} x={barX(index) + barW / 2} y={HEIGHT - 8} textAnchor="middle" className="fill-muted text-[9px]">
              {row.label}
            </text>
          ) : null,
        )}

        {/* Hit targets: a full-height strip per hour, larger than any bar. */}
        {rows.map((row, index) => (
          <rect
            key={row.start}
            x={PAD.left + index * slotW}
            y={PAD.top}
            width={slotW}
            height={PLOT_H}
            fill="transparent"
            onMouseEnter={() => setActive(index)}
            onClick={() => setActive(active === index ? null : index)}
          />
        ))}
      </svg>

      <p className="min-h-10 rounded-lg bg-background px-3 py-2 text-xs tabular-nums" aria-live="polite">
        {activeRow ? (
          <>
            <span className="font-semibold">{formatTime(activeRow.start)}</span>: {range(activeRow.people.low, activeRow.people.high)} in
            the pool
            {activeRow.predictedPeople !== null && ` · predicted ${activeRow.predictedPeople}`} · capacity {activeRow.capacity}
            {activeRow.maxCapacity > activeRow.capacity && ` (max ${activeRow.maxCapacity})`}
            {activeRow.atCapacity && (
              <span className="font-semibold text-band-long-ink">
                {" "}
                · capacity called
                {activeQueue!.high > 0 && `, about ${range(activeQueue!.low, activeQueue!.high)} in the queue`}
              </span>
            )}
          </>
        ) : (
          <span className="text-muted">Hover over or tap an hour to see its numbers.</span>
        )}
      </p>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm bg-accent" /> People in the pool (predicted)
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm bg-line" /> Room left before capacity
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm bg-bar-long" /> Capacity called
        </span>
      </div>
    </figure>
  );
}
