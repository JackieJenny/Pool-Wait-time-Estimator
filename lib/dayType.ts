import { CALENDAR, SCHEDULE, type Calendar, type Pattern, type Slot } from "@/data";
import { dowOf, toMinutes } from "./time";

export type HolidayReason = "school-holiday" | "public-holiday" | "teacher-only";

export interface DayInfo {
  ymd: string;
  /** Which pattern the crowds and waits follow. */
  pattern: Pattern;
  /** Which pattern the opening hours follow. */
  hoursPattern: Pattern;
  closed: boolean;
  closedMessage?: string;
  /** Minutes since midnight. */
  open: number;
  close: number;
  /** Closing early for lifeguard training. */
  earlyClose: boolean;
  capacity: number;
  /** Why a Monday-to-Friday date uses the weekend pattern. */
  holidayReason?: HolidayReason;
}

/** True on any day inside a school-holiday range, weekends included. */
export function isSchoolHoliday(ymd: string, calendar: Calendar = CALENDAR): boolean {
  return calendar.schoolHolidays.some(([start, end]) => ymd >= start && ymd <= end);
}

function holidayReasonFor(ymd: string, calendar: Calendar): HolidayReason | undefined {
  if (calendar.publicHolidays.includes(ymd)) return "public-holiday";
  if (isSchoolHoliday(ymd, calendar)) return "school-holiday";
  if (calendar.teacherOnlyDays.includes(ymd)) return "teacher-only";
  return undefined;
}

// Staff rule: school holidays, public holidays and teacher-only days are as busy as a weekend.
// Only weekends and public holidays change the opening hours; a school-holiday or
// teacher-only weekday keeps its normal weekday hours.
export function getDayInfo(ymd: string, calendar: Calendar = CALENDAR): DayInfo {
  const isWeekend = dowOf(ymd) >= 5;
  const holidayReason = isWeekend ? undefined : holidayReasonFor(ymd, calendar);
  const pattern: Pattern = isWeekend || holidayReason ? "weekend" : "weekday";
  const hoursPattern: Pattern = isWeekend || holidayReason === "public-holiday" ? "weekend" : "weekday";
  const hours = SCHEDULE[hoursPattern];

  const normalClose = toMinutes(hours.close);
  const trainingClose = toMinutes(calendar.lifeguardClose);
  const earlyClose = calendar.lifeguardTraining.includes(ymd) && trainingClose < normalClose;
  const closedMessage = calendar.closedDates[ymd];

  return {
    ymd,
    pattern,
    hoursPattern,
    closed: closedMessage !== undefined,
    ...(closedMessage !== undefined && { closedMessage }),
    open: toMinutes(hours.open),
    close: earlyClose ? trainingClose : normalClose,
    earlyClose,
    capacity: SCHEDULE[pattern].capacity,
    ...(holidayReason && { holidayReason }),
  };
}

/**
 * The day's slots, before any early close is applied.
 *
 * A school-holiday weekday is open longer than the weekend slots cover, so the
 * weekday slots fill the early morning and the evening around them.
 */
export function slotsForDay(day: DayInfo): Slot[] {
  if (day.pattern === day.hoursPattern) return SCHEDULE[day.pattern].slots;

  const weekendOpen = toMinutes(SCHEDULE.weekend.open);
  const weekendClose = toMinutes(SCHEDULE.weekend.close);
  const weekdaySlots = SCHEDULE.weekday.slots;
  return [
    ...weekdaySlots.filter((slot) => toMinutes(slot.start) < weekendOpen),
    ...SCHEDULE.weekend.slots,
    ...weekdaySlots.filter((slot) => toMinutes(slot.start) >= weekendClose),
  ];
}
