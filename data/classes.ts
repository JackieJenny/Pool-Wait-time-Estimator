export interface PoolClass {
  name: string;
  where: string;
  /** 0 = Monday .. 6 = Sunday */
  days: number[];
  start: string;
  end: string;
}

export const CLASSES: PoolClass[] = [
  { name: "AquaENERGY (Deep)", where: "Leisure Pool deep end", days: [0, 1, 2, 3, 4], start: "08:30", end: "09:15" },
  { name: "AquaENERGY (Deep)", where: "Leisure Pool deep end", days: [1, 3], start: "19:00", end: "20:00" },
];

/** Dates (YYYY-MM-DD) on which classes do not run. */
export const NO_CLASS_DATES: string[] = [];

/** When the Programmes (lap) pool is closed for Learn to Swim lessons. */
export interface LessonBlock {
  /** 0 = Monday .. 6 = Sunday */
  days: number[];
  start: string;
  end: string;
}

// From the pool, October 2026. Assumed to run on these days in the school holidays and on public holidays too.
export const LEARN_TO_SWIM: LessonBlock[] = [
  { days: [0, 1, 2, 3, 4], start: "15:15", end: "19:30" },
  { days: [5, 6], start: "08:00", end: "12:45" },
];
