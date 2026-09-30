"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { aucklandNow, dayParts, formatDayLabel, formatTime } from "@/lib/time";
import { bestRemaining, bestTimeLabel, currentStatus, visibleDays, type DayTimeline } from "@/lib/timeline";
import { formatWait, type LiveOverride } from "@/lib/waitSources";
import { BusySection } from "./BusySection";
import { DayPicker } from "./DayPicker";
import { LongWaitNotice } from "./LongWaitNotice";
import { NowCard } from "./NowCard";
import { PageFooter } from "./PageFooter";
import { Timeline } from "./Timeline";

// The current minute, as a number that only changes once a minute.
// It is null on the server and during hydration, so server and client markup match.
function subscribeToClock(onChange: () => void): () => void {
  const timer = setInterval(onChange, 15_000);
  return () => clearInterval(timer);
}
const getMinuteStamp = (): number | null => Math.floor(Date.now() / 60_000);
const getServerMinuteStamp = (): number | null => null;

const HOLIDAY_NOTES = {
  "school-holiday": "School holidays: as busy as a weekend, with the usual weekday opening hours.",
  "public-holiday": "Public holiday: weekend hours and crowds apply.",
  "teacher-only": "Teacher-only day: as busy as a weekend, with the usual weekday opening hours.",
} as const;

interface WaitBoardProps {
  days: DayTimeline[];
  live: LiveOverride | null;
  modelActive: boolean;
  /** Demo mode: pretend it is this time today (minutes since midnight). Set with ?at=13:00 in the address. */
  demoMinutes: number | null;
  /** Demo mode: pretend today is this date. Set with ?date=2026-10-14 in the address. */
  demoYmd: string | null;
}

export function WaitBoard({ days, live, modelActive, demoMinutes, demoYmd }: WaitBoardProps) {
  const minuteStamp = useSyncExternalStore(subscribeToClock, getMinuteStamp, getServerMinuteStamp);
  const realClock = minuteStamp === null ? null : aucklandNow(new Date(minuteStamp * 60_000));
  const isDemo = demoMinutes !== null || demoYmd !== null;
  const clock = realClock && { ymd: demoYmd ?? realClock.ymd, minutes: demoMinutes ?? realClock.minutes };
  const arrivalLabel = demoMinutes !== null ? `at ${formatTime(demoMinutes)}` : "now";
  const demoDayLabel = demoYmd ? `${dayParts(demoYmd).weekday} ${dayParts(demoYmd).date}` : "today";
  const [pickedYmd, setPickedYmd] = useState<string | null>(null);

  // The page may have been open since yesterday, so "today" comes from the clock, not from days[0].
  const todayYmd = clock?.ymd ?? days[0].day.ymd;
  const visible = visibleDays(days, todayYmd);
  const selected = visible.find((timeline) => timeline.day.ymd === pickedYmd) ?? visible[0];

  if (!selected) {
    return (
      <main className="mx-auto w-full max-w-md px-4 py-10">
        <p className="text-muted">Wait times are being updated. Please refresh the page.</p>
      </main>
    );
  }

  const isToday = selected.day.ymd === todayYmd;
  const status = clock ? currentStatus(days, clock.ymd, clock.minutes, live) : null;
  const best = clock && isToday ? bestRemaining(selected, clock.minutes) : null;
  const dayLabel = formatDayLabel(selected.day.ymd, todayYmd);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
      <header>
        <p className="text-sm font-medium text-accent">Albany Pools</p>
        <h1 className="text-2xl font-semibold tracking-tight">Estimated wait times</h1>
      </header>

      {isDemo && (
        <p className="rounded-xl border border-accent px-3 py-2 text-sm">
          <span className="font-semibold">Demo view.</span> Showing {demoDayLabel} as if you arrived {arrivalLabel}.{" "}
          <Link href="/" className="font-medium text-accent underline">
            Show the live time
          </Link>
        </p>
      )}

      <NowCard status={status} arrivalLabel={arrivalLabel} />

      <section aria-labelledby="timeline-heading" className="flex flex-col gap-3">
        <DayPicker days={visible} todayYmd={todayYmd} selectedYmd={selected.day.ymd} onSelect={setPickedYmd} />

        <div>
          <h2 id="timeline-heading" className="text-lg font-semibold">
            {dayLabel === "Today" ? "Today's estimated wait times" : `Estimated wait times: ${dayLabel}`}
          </h2>
          <p className="text-sm text-muted">
            These are estimates for a typical day, adjusted for the weather forecast. The wait on the day may be
            shorter or longer.
          </p>
          {selected.day.holidayReason && (
            <p className="text-sm text-muted">{HOLIDAY_NOTES[selected.day.holidayReason]}</p>
          )}
          {best && clock && (
            <p className="mt-1 text-sm">
              <span className="font-medium">Shortest estimated wait today:</span>{" "}
              {isDemo && best.start <= clock.minutes ? formatTime(clock.minutes) : bestTimeLabel(best, clock.minutes)},{" "}
              {formatWait(best.wait).toLowerCase()}
            </p>
          )}
        </div>

        <LongWaitNotice reasons={selected.reasons} dayLabel={dayLabel} />

        <Timeline
          timeline={selected}
          nowMinutes={isToday && clock ? clock.minutes : null}
          nowLabel={isDemo ? "Demo time" : "Now"}
        />
      </section>

      <BusySection timeline={selected} />
      <PageFooter timeline={selected} modelActive={modelActive} />
    </main>
  );
}
