"use client";

import { useState } from "react";
import { dayParts, formatMonth, monthGrid } from "@/lib/time";
import type { DayTimeline } from "@/lib/timeline";

const WEEKDAY_HEADINGS = ["M", "T", "W", "T", "F", "S", "S"];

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

/** A month calendar for picking a date to look up. */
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
                const label = `${weekday} ${date}${timeline.day.closed ? ", closed" : ""}`;
                return (
                  <td key={ymd} className="p-0">
                    <button
                      type="button"
                      onClick={() => onSelect(ymd)}
                      aria-pressed={isSelected}
                      aria-label={label}
                      title={label}
                      className={`h-10 w-full cursor-pointer rounded-lg font-medium tabular-nums ${
                        isSelected ? "bg-accent text-surface" : "border border-line"
                      } ${isToday ? "underline underline-offset-4" : ""}`}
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
