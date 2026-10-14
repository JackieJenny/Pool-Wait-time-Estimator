"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { aucklandNow, dayParts, formatDayLabel, formatTime } from "@/lib/time";
import {
  arrivalStatus,
  bestRemaining,
  bestTimeLabel,
  currentStatus,
  visibleDays,
  type DayTimeline,
} from "@/lib/timeline";
import { formatWait, type LiveOverride } from "@/lib/waitSources";
import { StaffSection } from "./StaffSection";
import { CalendarPanel } from "./CalendarPanel";
import { DayPicker } from "./DayPicker";
import { DayStrip } from "./DayStrip";
import { LiveRefresh } from "./LiveRefresh";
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

interface WaitBoardProps {
  days: DayTimeline[];
  live: LiveOverride | null;
  modelActive: boolean;
  /** Demo mode: pretend it is this time today (minutes since midnight). Set with ?at=13:00 in the address. */
  demoMinutes: number | null;
  /** Demo mode: pretend today is this date. Set with ?date=2026-10-14 in the address. */
  demoYmd: string | null;
  /** The last date the calendar offers. */
  lookaheadEnd: string;
}

export function WaitBoard({ days, live, modelActive, demoMinutes, demoYmd, lookaheadEnd }: WaitBoardProps) {
  const minuteStamp = useSyncExternalStore(subscribeToClock, getMinuteStamp, getServerMinuteStamp);
  const realClock = minuteStamp === null ? null : aucklandNow(new Date(minuteStamp * 60_000));
  const isDemo = demoMinutes !== null || demoYmd !== null;
  const clock = realClock && { ymd: demoYmd ?? realClock.ymd, minutes: demoMinutes ?? realClock.minutes };
  const arrivalLabel = demoMinutes !== null ? `at ${formatTime(demoMinutes)}` : "now";
  const demoDayLabel = demoYmd ? `${dayParts(demoYmd).weekday} ${dayParts(demoYmd).date}` : "today";
  const [pickedYmd, setPickedYmd] = useState<string | null>(null);
  // A time slot the visitor tapped, to see the wait for arriving then.
  const [pickedSlot, setPickedSlot] = useState<{ ymd: string; start: number } | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);

  // The page may have been open since yesterday, so "today" comes from the clock, not from days[0].
  const todayYmd = clock?.ymd ?? days[0].day.ymd;
  const visible = visibleDays(days, todayYmd);
  // The calendar offers every built day from today to the look-ahead end (and always this week).
  const lookahead = days.filter(
    (timeline) => timeline.day.ymd >= todayYmd && (timeline.day.ymd <= lookaheadEnd || visible.includes(timeline)),
  );
  const selected = lookahead.find((timeline) => timeline.day.ymd === pickedYmd) ?? visible[0];
  const beyondThisWeek = selected !== undefined && !visible.includes(selected);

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
  const nowMinutes = isToday && clock ? clock.minutes : null;

  // The chosen slot only counts while it belongs to the day on screen and has not ended.
  const chosen = pickedSlot?.ymd === selected.day.ymd ? arrivalStatus(selected, pickedSlot.start) : null;
  const picked = chosen?.kind === "open" && (nowMinutes === null || chosen.row.end > nowMinutes) ? chosen : null;
  const pickedStart = picked?.row.start ?? null;
  const dayPrefix = dayLabel === "Today" ? "" : dayLabel === "Tomorrow" ? "tomorrow " : `on ${dayLabel} `;

  function handleSelectDay(ymd: string) {
    setPickedYmd(ymd);
    setPickedSlot(null);
    setCalendarOpen(false);
  }

  function handlePick(start: number) {
    const row = selected.rows.find((candidate) => candidate.start === start);
    const isCurrentRow = row !== undefined && nowMinutes !== null && row.start <= nowMinutes && row.end > nowMinutes;
    // The slot under way is simply "now"; tapping the chosen slot again clears it.
    setPickedSlot(isCurrentRow || start === pickedStart ? null : { ymd: selected.day.ymd, start });

    // Bring the card into view only when it is off screen; on a desktop it usually sits beside the timeline.
    const card = document.getElementById("now-card");
    const box = card?.getBoundingClientRect();
    if (card && box && (box.top < 0 || box.bottom > window.innerHeight)) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      card.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6 lg:max-w-7xl lg:gap-6 lg:px-8 lg:py-10">
      {!isDemo && <LiveRefresh />}
      <header>
        <p className="text-sm font-medium text-accent">Albany Pools</p>
        <h1 className="text-2xl font-semibold tracking-tight lg:text-3xl">Estimated wait times</h1>
      </header>

      {isDemo && (
        <p className="rounded-xl border border-accent px-3 py-2 text-sm">
          <span className="font-semibold">Demo view.</span> Showing {demoDayLabel} as if you arrived {arrivalLabel}.{" "}
          <Link href="/" className="font-medium text-accent underline">
            Show the live time
          </Link>
        </p>
      )}

      {/* Phones: one column. Desktops: the wait card and a list of days on the left, the day's detail on the right. */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[23rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div className="flex flex-col gap-5">
          <NowCard
            status={picked ?? status}
            arrivalLabel={picked ? `${dayPrefix}at ${picked.row.label}` : arrivalLabel}
            reset={picked ? { label: isDemo ? "Back to the demo time" : "Back to now", onReset: () => setPickedSlot(null) } : null}
          />

          <div className="flex flex-col gap-3 lg:rounded-2xl lg:border lg:border-line lg:bg-surface lg:p-4">
            <h2 className="hidden text-sm font-medium text-muted lg:block">Choose a day</h2>
            <DayPicker days={visible} todayYmd={todayYmd} selectedYmd={selected.day.ymd} onSelect={handleSelectDay} />

            {lookahead.length > visible.length && !calendarOpen && (
              <div className="flex items-center justify-between gap-2 lg:flex-col lg:items-stretch">
                {beyondThisWeek ? (
                  <button
                    type="button"
                    onClick={() => handleSelectDay(todayYmd)}
                    className="flex cursor-pointer items-center gap-1.5 rounded-full border border-accent px-3 py-1 text-sm font-medium"
                  >
                    {dayLabel}
                    <span aria-hidden="true">✕</span>
                    <span className="sr-only">, back to today</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setCalendarOpen(true)}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-accent lg:justify-center lg:py-2 lg:hover:border-accent"
                >
                  <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 fill-current">
                    <path d="M6 1h2v2h4V1h2v2h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h3V1Zm10 7H4v9h12V8Z" />
                  </svg>
                  More dates
                </button>
              </div>
            )}

            {calendarOpen && (
              <CalendarPanel
                days={lookahead}
                todayYmd={todayYmd}
                selectedYmd={selected.day.ymd}
                onSelect={handleSelectDay}
                onClose={() => setCalendarOpen(false)}
              />
            )}
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <section aria-labelledby="timeline-heading" className="flex flex-col gap-3">
            <div>
              <h2 id="timeline-heading" className="text-lg font-semibold">
                {dayLabel === "Today" ? "Today's estimated wait times" : `Estimated wait times: ${dayLabel}`}
              </h2>
              <p className="text-sm text-muted">
                {selected.forecastWeather
                  ? "Estimates for a typical day and the forecast weather."
                  : "No forecast for this date yet, so this uses typical weather for the time of year."}
              </p>
              {best && clock && (
                <p className="mt-1 text-sm">
                  <span className="font-medium">Shortest estimated wait today:</span>{" "}
                  {isDemo && best.start <= clock.minutes ? formatTime(clock.minutes) : bestTimeLabel(best, clock.minutes)},{" "}
                  {formatWait(best.wait).toLowerCase()}
                </p>
              )}
            </div>

            <DayStrip timeline={selected} nowMinutes={nowMinutes} pickedStart={pickedStart} onPick={handlePick} />

            <LongWaitNotice reasons={selected.reasons} dayLabel={dayLabel} />

            <Timeline
              timeline={selected}
              nowMinutes={nowMinutes}
              nowLabel={isDemo ? "Demo time" : "Now"}
              pickedStart={pickedStart}
              onPick={handlePick}
            />
          </section>

          <StaffSection timeline={selected} />
        </div>
      </div>

      <PageFooter timeline={selected} modelActive={modelActive} />
    </main>
  );
}
