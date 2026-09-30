import { CALENDAR, SCHEDULE, type Calendar, type Pattern } from "@/data";
import { dowOf, toMinutes } from "./time";

export type HolidayReason = "school-holiday" | "public-holiday" | "teacher-only";

export interface DayInfo {
  ymd: string;
  pattern: Pattern;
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

function holidayReasonFor(ymd: string, calendar: Calendar): HolidayReason | undefined {
  if (calendar.publicHolidays.includes(ymd)) return "public-holiday";
  if (calendar.schoolHolidays.some(([start, end]) => ymd >= start && ymd <= end)) return "school-holiday";
  if (calendar.teacherOnlyDays.includes(ymd)) return "teacher-only";
  return undefined;
}

// Staff rule: school holidays, public holidays and teacher-only days run like a weekend.
export function getDayInfo(ymd: string, calendar: Calendar = CALENDAR): DayInfo {
  const isWeekend = dowOf(ymd) >= 5;
  const holidayReason = isWeekend ? undefined : holidayReasonFor(ymd, calendar);
  const pattern: Pattern = isWeekend || holidayReason ? "weekend" : "weekday";
  const schedule = SCHEDULE[pattern];

  const normalClose = toMinutes(schedule.close);
  const trainingClose = toMinutes(calendar.lifeguardClose);
  const earlyClose = calendar.lifeguardTraining.includes(ymd) && trainingClose < normalClose;
  const closedMessage = calendar.closedDates[ymd];

  return {
    ymd,
    pattern,
    closed: closedMessage !== undefined,
    ...(closedMessage !== undefined && { closedMessage }),
    open: toMinutes(schedule.open),
    close: earlyClose ? trainingClose : normalClose,
    earlyClose,
    capacity: schedule.capacity,
    ...(holidayReason && { holidayReason }),
  };
}
