"use client";

import { useState } from "react";
import { formatTime } from "@/lib/time";
import type { TimelineRow } from "@/lib/timeline";

// How many people 1-4 lifeguards on poolside cover, from the shift notes. Drawn as dotted lines.
const LIFEGUARD_STEPS = [
  { people: 40, guards: 1 },
  { people: 80, guards: 2 },
  { people: 120, guards: 3 },
  { people: 150, guards: 4 },
];
const TICK_STEP = 40;

// Chart geometry in SVG units; the SVG scales to the container's width.
const WIDTH = 340;
const HEIGHT = 210;
const PAD = { top: 10, right: 30, bottom: 24, left: 30 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

function range(low: number, high: number): string {
  return low === high ? String(low) : `${low}–${high}`;
}

interface PeopleChartProps {
  rows: TimelineRow[];
  /** Top of the people axis. */
  scaleMax: number;
}

/** People in the Leisure pool through the day, against capacity. */
export function PeopleChart({ rows, scaleMax }: PeopleChartProps) {
  const [active, setActive] = useState<number | null>(null);
  if (rows.length === 0) return null;

  const dayStart = rows[0].start;
  const dayEnd = rows.at(-1)!.end;
  const x = (minutes: number) => PAD.left + ((minutes - dayStart) / (dayEnd - dayStart)) * PLOT_W;
  const y = (people: number) => PAD.top + PLOT_H - (Math.min(people, scaleMax) / scaleMax) * PLOT_H;
  const mid = (row: TimelineRow) => x((row.start + row.end) / 2);

  const band = [
    ...rows.map((row) => `${mid(row)},${y(row.people.high)}`),
    ...[...rows].reverse().map((row) => `${mid(row)},${y(row.people.low)}`),
  ].join(" ");
  const predicted = rows.filter((row) => row.predictedPeople !== null);
  const stepPath = (value: (row: TimelineRow) => number) =>
    rows.map((row, index) => `${index === 0 ? "M" : "L"}${x(row.start)},${y(value(row))} L${x(row.end)},${y(value(row))}`).join(" ");
  const showMax = rows.some((row) => row.maxCapacity > row.capacity);

  const ticks = Array.from({ length: Math.floor(scaleMax / TICK_STEP) + 1 }, (_, index) => index * TICK_STEP);
  // Label every other slot on the time axis so the labels never collide on a phone.
  const timeLabels = rows.filter((_, index) => index % 2 === 0);
  const activeRow = active === null ? null : rows[active];

  return (
    <figure className="mt-4">
      <figcaption className="text-sm font-medium">People in the Leisure pool, against capacity</figcaption>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-2 w-full touch-manipulation select-none"
        role="img"
        aria-label="Line chart of people in the Leisure pool by time, with capacity. The table below has the same numbers."
        onMouseLeave={() => setActive(null)}
      >
        {/* People axis: recessive gridlines and labels. */}
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-line" strokeWidth={tick === 0 ? 1 : 0.5} />
            <text x={PAD.left - 5} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted text-[9px] tabular-nums">
              {tick}
            </text>
          </g>
        ))}

        {/* Lifeguard levels. */}
        {LIFEGUARD_STEPS.filter((step) => step.people <= scaleMax).map((step) => (
          <g key={step.people}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y(step.people)}
              y2={y(step.people)}
              className="stroke-muted"
              strokeWidth={0.75}
              strokeDasharray="1.5 2.5"
            />
            <text x={WIDTH - PAD.right + 4} y={y(step.people)} dy="0.32em" className="fill-muted text-[8px]">
              {step.guards} LG
            </text>
          </g>
        ))}

        {/* In-pool range from the staff estimate. */}
        <polygon points={band} className="fill-accent/20 stroke-accent/40" strokeWidth={0.75} strokeLinejoin="round" />

        {/* Capacity, and the most it could be with every possible lifeguard. */}
        {showMax && (
          <path d={stepPath((row) => row.maxCapacity)} className="fill-none stroke-muted" strokeWidth={1.5} strokeDasharray="4 3" />
        )}
        <path d={stepPath((row) => row.capacity)} className="fill-none stroke-foreground" strokeWidth={2} strokeLinejoin="round" />

        {/* Predicted count. */}
        {predicted.length > 1 && (
          <polyline
            points={predicted.map((row) => `${mid(row)},${y(row.predictedPeople!)}`).join(" ")}
            className="fill-none stroke-accent"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {predicted.map((row) => (
          <circle key={row.start} cx={mid(row)} cy={y(row.predictedPeople!)} r={3} className="fill-accent stroke-surface" strokeWidth={1.5} />
        ))}

        {/* Hours where lifeguards would call capacity. */}
        {rows
          .filter((row) => row.atCapacity)
          .map((row) => (
            <circle key={row.start} cx={mid(row)} cy={y(row.capacity)} r={4.5} className="fill-bar-long stroke-surface" strokeWidth={1.5} />
          ))}

        {/* Time axis. */}
        {timeLabels.map((row) => (
          <text key={row.start} x={mid(row)} y={HEIGHT - 8} textAnchor="middle" className="fill-muted text-[9px]">
            {row.label}
          </text>
        ))}

        {/* Crosshair for the hovered or tapped hour. */}
        {activeRow && (
          <line x1={mid(activeRow)} x2={mid(activeRow)} y1={PAD.top} y2={PAD.top + PLOT_H} className="stroke-foreground/40" strokeWidth={1} />
        )}

        {/* Hit targets: a full-height strip per hour, larger than any mark. */}
        {rows.map((row, index) => (
          <rect
            key={row.start}
            x={x(row.start)}
            y={PAD.top}
            width={x(row.end) - x(row.start)}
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
            {activeRow.atCapacity && ` (demand up to ${activeRow.demand.high})`}
            {activeRow.predictedPeople !== null && ` · predicted ${activeRow.predictedPeople}`} · capacity {activeRow.capacity}
            {activeRow.maxCapacity > activeRow.capacity && ` (max ${activeRow.maxCapacity})`}
            {activeRow.atCapacity && <span className="font-semibold text-band-long-ink"> · capacity called</span>}
          </>
        ) : (
          <span className="text-muted">Hover over or tap a time to see its numbers.</span>
        )}
      </p>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-4 rounded-sm border border-accent/40 bg-accent/20" /> In the pool
          (staff estimate)
        </span>
        <span className="flex items-center gap-1.5">
          <svg aria-hidden="true" viewBox="0 0 16 8" className="h-2 w-4">
            <line x1="0" y1="4" x2="16" y2="4" className="stroke-accent" strokeWidth="2" />
            <circle cx="8" cy="4" r="2.5" className="fill-accent" />
          </svg>
          Predicted
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-0.5 w-4 bg-foreground" /> Capacity
        </span>
        {showMax && (
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block w-4 border-t-2 border-dashed border-muted" /> Max with most lifeguards
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full bg-bar-long" /> Capacity called
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block w-4 border-t border-dotted border-muted" /> Lifeguards (LG) on poolside: 1
          covers 40, 2 cover 80, 3 cover 120, 4 cover 150
        </span>
      </div>
    </figure>
  );
}
