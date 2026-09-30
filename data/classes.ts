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
