// All pool times are Auckland times, whatever the device or server is set to.
// Dates are handled as "YYYY-MM-DD" strings and times as minutes since midnight.

const TIME_ZONE = "Pacific/Auckland";

const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function aucklandNow(date: Date): { ymd: string; minutes: number } {
  const parts: Record<string, string> = {};
  for (const part of partsFormat.formatToParts(date)) parts[part.type] = part.value;
  return {
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function toUtcDate(ymd: string): Date {
  return new Date(`${ymd}T00:00:00Z`);
}

/** 0 = Monday .. 6 = Sunday */
export function dowOf(ymd: string): number {
  return (toUtcDate(ymd).getUTCDay() + 6) % 7;
}

export function addDays(ymd: string, n: number): string {
  const date = toUtcDate(ymd);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

export function toMinutes(hhmm: string): number {
  const [hours, minutes] = hhmm.split(":").map(Number);
  return hours * 60 + minutes;
}

/** Demo mode: "13:00" -> 780. Returns null for anything that is not a 24-hour HH:MM time. */
export function parseDemoTime(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

/** Demo mode: returns the date if it is a real "YYYY-MM-DD" date, otherwise null. */
export function parseDemoDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = toUtcDate(value);
  // An impossible date such as 2026-02-30 either fails to parse or rolls over to another day.
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

/** 690 -> "11:30am", 480 -> "8am" */
export function formatTime(minutes: number): string {
  const hours24 = Math.floor(minutes / 60) % 24;
  const mins = minutes % 60;
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const suffix = hours24 < 12 ? "am" : "pm";
  return mins === 0 ? `${hours12}${suffix}` : `${hours12}:${String(mins).padStart(2, "0")}${suffix}`;
}

/** "2026-10-03" -> { weekday: "Sat", date: "3 Oct" } */
export function dayParts(ymd: string): { weekday: string; date: string } {
  const date = toUtcDate(ymd);
  return { weekday: WEEKDAYS[dowOf(ymd)], date: `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}` };
}

/** "Today", "Tomorrow", or "Sat 3 Oct" */
export function formatDayLabel(ymd: string, todayYmd: string): string {
  if (ymd === todayYmd) return "Today";
  if (ymd === addDays(todayYmd, 1)) return "Tomorrow";
  const { weekday, date } = dayParts(ymd);
  return `${weekday} ${date}`;
}

/** Whole days from one date to another; negative if "to" is earlier. */
export function daysBetween(fromYmd: string, toYmd: string): number {
  return Math.round((toUtcDate(toYmd).getTime() - toUtcDate(fromYmd).getTime()) / 86_400_000);
}

/** "2026-10" -> weeks of dates, Monday first, with null for days outside the month. */
export function monthGrid(yearMonth: string): (string | null)[][] {
  const first = `${yearMonth}-01`;
  const cells: (string | null)[] = Array.from({ length: dowOf(first) }, () => null);
  for (let day = first; day.startsWith(yearMonth); day = addDays(day, 1)) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

/** "2026-10" -> "October 2026" */
export function formatMonth(yearMonth: string): string {
  const [year, month] = yearMonth.split("-");
  return `${MONTH_NAMES[Number(month) - 1]} ${year}`;
}
