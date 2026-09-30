import { formatTime } from "@/lib/time";
import type { DayTimeline } from "@/lib/timeline";

export function PageFooter({ timeline, modelActive }: { timeline: DayTimeline; modelActive: boolean }) {
  const { day, classes } = timeline;

  return (
    <footer className="flex flex-col gap-2 border-t border-line pt-4 text-sm text-muted">
      {!day.closed && (
        <p>
          <span className="font-medium text-foreground">
            Open {formatTime(day.open)}–{formatTime(day.close)}
          </span>
          {classes.map((poolClass) => (
            <span key={poolClass.start} className="block">
              {poolClass.name}: {formatTime(poolClass.start)}–{formatTime(poolClass.end)}
            </span>
          ))}
        </p>
      )}
      <p>Estimates only, not a live count. Waits can be longer on hot or wet days.</p>
      <p>
        {modelActive
          ? "Predicted by a demo model trained on synthetic data."
          : "Based on staff estimates."}
      </p>
    </footer>
  );
}
