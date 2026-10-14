import scheduleJson from "./schedule.json";
import calendarJson from "./calendar.json";
import climateJson from "./climate.json";

export type Pattern = "weekday" | "weekend";

export interface Slot {
  /** 24-hour "HH:MM". A slot runs until the next slot starts, or until close. */
  start: string;
  low: number;
  high: number;
  /** Typical wait in minutes, from staff. */
  wait: number;
  /** Staff gave the wait as "or more". */
  plus?: boolean;
  rock?: boolean;
  adults?: boolean;
  /** Overrides the pattern's capacity for this slot. */
  capacity?: number;
}

/** A slot on a particular day, with the capacity that applies to it. */
export type DaySlot = Slot & { capacity: number };

export interface PatternSchedule {
  open: string;
  close: string;
  capacity: number;
  slots: Slot[];
}

export interface Calendar {
  /** Inclusive YYYY-MM-DD ranges. */
  schoolHolidays: [string, string][];
  /** Observed (Mondayised) dates. */
  publicHolidays: string[];
  teacherOnlyDays: string[];
  lifeguardTraining: string[];
  lifeguardClose: string;
  /** Date -> message shown to visitors. */
  closedDates: Record<string, string>;
  /** The last date visitors can look up in the calendar. */
  lookaheadEnd: string;
}

export const SCHEDULE = scheduleJson as Record<Pattern, PatternSchedule>;
export const CALENDAR = calendarJson as unknown as Calendar;
/** Index 0 = January. */
export const CLIMATE: { monthlyMeanTempC: number[]; monthlyRainDayProb: number[] } = climateJson;
