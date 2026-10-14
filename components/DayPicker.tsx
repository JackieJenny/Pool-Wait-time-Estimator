import type { HolidayReason } from "@/lib/dayType";
import { dayParts } from "@/lib/time";
import { busiestRow, type DayTimeline } from "@/lib/timeline";
import { formatWait } from "@/lib/waitSources";
import { BAND_CLASSES } from "./NowCard";

const HOLIDAY_LABELS: Record<HolidayReason, string> = {
  "school-holiday": "School holidays",
  "public-holiday": "Public holiday",
  "teacher-only": "Teacher-only day",
};

interface DayPickerProps {
  days: DayTimeline[];
  todayYmd: string;
  selectedYmd: string;
  onSelect: (ymd: string) => void;
}

/** A row of day tiles on phones; on desktops a list that also shows each day's longest wait. */
export function DayPicker({ days, todayYmd, selectedYmd, onSelect }: DayPickerProps) {
  return (
    <div role="group" aria-label="Choose a day" className="grid grid-cols-7 gap-1 lg:grid-cols-1 lg:gap-1.5">
      {days.map((timeline) => {
        const { day } = timeline;
        const { weekday, date } = dayParts(day.ymd);
        const selected = day.ymd === selectedYmd;
        const busiest = busiestRow(timeline);
        return (
          <button
            key={day.ymd}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(day.ymd)}
            className={`relative flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border px-0.5 py-1.5 text-center leading-tight lg:min-h-0 lg:flex-row lg:justify-between lg:gap-3 lg:px-3 lg:py-2.5 lg:text-left ${
              selected ? "border-accent bg-accent text-surface" : "border-line bg-surface lg:hover:border-accent"
            }`}
          >
            <span className="flex flex-col items-center lg:items-start">
              <span className="text-xs font-semibold lg:text-sm">
                {day.ymd === todayYmd ? "Today" : weekday}
                <span className="hidden font-normal lg:inline">{day.ymd === todayYmd ? `, ${weekday}` : ""}</span>
              </span>
              <span className={`text-[11px] lg:text-xs ${selected ? "" : "text-muted"}`}>
                {date}
                {day.holidayReason && <span className="hidden lg:inline"> · {HOLIDAY_LABELS[day.holidayReason]}</span>}
              </span>
            </span>

            <span className="hidden shrink-0 lg:block">
              {day.closed || !busiest ? (
                <span className="text-xs font-medium">Closed</span>
              ) : (
                <span
                  className={`inline-block min-w-16 rounded-md px-2 py-0.5 text-center text-xs font-semibold ${BAND_CLASSES[busiest.band]}`}
                >
                  <span className="sr-only">Longest wait </span>
                  {formatWait(busiest.wait)}
                </span>
              )}
            </span>

            {day.holidayReason && (
              <>
                <span
                  aria-hidden="true"
                  className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full lg:hidden ${selected ? "bg-surface" : "bg-accent"}`}
                />
                <span className="sr-only lg:hidden">, holiday</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
