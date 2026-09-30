import { dayParts } from "@/lib/time";
import type { DayTimeline } from "@/lib/timeline";

interface DayPickerProps {
  days: DayTimeline[];
  todayYmd: string;
  selectedYmd: string;
  onSelect: (ymd: string) => void;
}

export function DayPicker({ days, todayYmd, selectedYmd, onSelect }: DayPickerProps) {
  return (
    <div role="group" aria-label="Choose a day" className="grid grid-cols-7 gap-1">
      {days.map(({ day }) => {
        const { weekday, date } = dayParts(day.ymd);
        const selected = day.ymd === selectedYmd;
        return (
          <button
            key={day.ymd}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(day.ymd)}
            className={`relative flex min-h-14 flex-col items-center justify-center rounded-xl border px-0.5 py-1.5 text-center leading-tight ${
              selected ? "border-accent bg-accent text-surface" : "border-line bg-surface"
            }`}
          >
            <span className="text-xs font-semibold">{day.ymd === todayYmd ? "Today" : weekday}</span>
            <span className={`text-[11px] ${selected ? "" : "text-muted"}`}>{date}</span>
            {day.holidayReason && (
              <>
                <span
                  aria-hidden="true"
                  className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${selected ? "bg-surface" : "bg-accent"}`}
                />
                <span className="sr-only">, holiday hours</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
