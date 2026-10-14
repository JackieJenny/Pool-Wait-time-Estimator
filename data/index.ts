import scheduleJson from "./schedule.json";
import calendarJson from "./calendar.json";
import climateJson from "./climate.json";
import lifeguardsJson from "./lifeguards.json";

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
}

export interface PatternSchedule {
  open: string;
  close: string;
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

export interface RosterBlock {
  start: string;
  end: string;
  /** Lifeguards expected to be working. */
  expected: number;
  /** Most lifeguards possible on poolside. */
  max: number;
}

export interface LifeguardConfig {
  /** Index = lifeguards in the Leisure pool, value = Leisure-pool capacity. */
  capacityByLifeguards: number[];
  /** Lifeguards the Programmes pool takes while it is open. */
  programmesPoolLifeguards: number;
  /** Busy days (weekends and holidays) use the weekend roster. */
  roster: Record<Pattern, RosterBlock[]>;
}

export const LIFEGUARDS: LifeguardConfig = lifeguardsJson;
