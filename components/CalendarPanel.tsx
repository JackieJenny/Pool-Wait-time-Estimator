"use client";

import { useState } from "react";
import { dayParts, formatMonth, monthGrid } from "@/lib/time";
import { peakBand, type DayTimeline } from "@/lib/timeline";
import type { WaitBand } from "@/lib/waitSources";
import { BAND_CLASSES } from "./NowCard";

const WEEKDAY_HEADINGS = ["M", "T", "W", "T", "F", "S", "S"];

const BAND_LABELS: Record<WaitBand, string> = {
  none: "No wait",
  short: "Short wait",
  medium: "Medium wait",
  long: "Long wait",
};

interface CalendarPanelProps {
  /** Days that can be picked, in date order. */
  days: DayTimeline[];
  todayYmd: string;
  selectedYmd: string;
  onSelect: (ymd: string) => void;
  onClose: () => void;
}

function addMonths(yearMonth: string, count: number): string {
  const [year, month] = yearMonth.split("-").map(Number);
  const index = year * 12 + (month - 1) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** A month calendar where each date is coloured by its longest expected wait. */
export function CalendarPanel({ days, todayYmd, selectedYmd, onSelect, onClose }: CalendarPanelProps) {
  const byDate = new Map(days.map((timeline) => [timeline.day.ymd, timeline]));
  const firstMonth = todayYmd.slice(0, 7);
  const lastMonth = days.at(-1)?.day.ymd.slice(0, 7) ?? firstMonth;
  const [month, setMonth] = useState(selectedYmd.slice(0, 7));

  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, -1))}
          disabled={month <= firstMonth}
          aria-label="Previous month"
          className="h-9 w-9 cursor-pointer rounded-lg text-lg disabled:cursor-default disabled:opacity-30"
        >
          ‹
        </button>
        <h3 className="font-semibold" aria-live="polite">
          {formatMonth(month)}
        </h3>
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, 1))}
          disabled={month >= lastMonth}
          aria-label="Next month"
          className="h-9 w-9 cursor-pointer rounded-lg text-lg disabled:cursor-default disabled:opacity-30"
        >
          ›
        </button>
      </div>

      <table className="mt-2 w-full table-fixed border-separate border-spacing-1 text-center text-sm">
        <thead>
          <tr>
            {WEEKDAY_HEADINGS.map((heading, index) => (
              <th key={index} scope="col" className="text-xs font-medium text-muted">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(month).map((week, weekIndex) => (
            <tr key={weekIndex}>
              {week.map((ymd, dayIndex) => {
                if (!ymd) return <td key={dayIndex} />;
                const timeline = byDate.get(ymd);
                const band = timeline ? peakBand(timeline) : null;
                const { weekday, date } = dayParts(ymd);
                const dayNumber = Number(ymd.slice(8));

                if (!timeline) {
                  return (
                    <td key={ymd} className="h-10 text-muted opacity-40">
                      {dayNumber}
                    </td>
                  );
                }

                const isSelected = ymd === selectedYmd;
                const isToday = ymd === todayYmd;
                const label = `${weekday} ${date}: ${timeline.day.closed ? "closed" : band ? BAND_LABELS[band].toLowerCase() : ""}`;
                return (
                  <td key={ymd} className="p-0">
                    <button
                      type="button"
                      onClick={() => onSelect(ymd)}
                      aria-pressed={isSelected}
                      aria-label={label}
                      title={label}
                      className={`h-10 w-full cursor-pointer rounded-lg font-medium tabular-nums ${
                        band ? BAND_CLASSES[band] : "border border-line"
                      } ${isSelected ? "outline-2 outline-offset-1 outline-accent" : ""} ${isToday ? "underline underline-offset-4" : ""}`}
                    >
                      {dayNumber}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span>Longest wait that day:</span>
        {(Object.keys(BAND_LABELS) as WaitBand[]).map((band) => (
          <span key={band} className="flex items-center gap-1">
            <span aria-hidden="true" className={`inline-block h-3 w-3 rounded ${BAND_CLASSES[band]}`} />
            {BAND_LABELS[band]}
          </span>
        ))}
      </div>

      <button
        type="button"
        onClick={onClose}
        className="mt-3 w-full cursor-pointer rounded-lg border border-line py-2 text-sm font-medium"
      >
        Close calendar
      </button>
    </div>
  );
}
