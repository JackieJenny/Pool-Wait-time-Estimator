// Leisure-pool capacity from the lifeguards on duty.
//
// Lifeguards cover both pools, but headcounts are for the Leisure pool only.
// While the Programmes pool is open it needs its own lifeguard, so fewer are
// left for the Leisure pool. During Learn to Swim the Programmes pool is closed
// to the public and every lifeguard can be in the Leisure pool.

import { LIFEGUARDS, type LifeguardConfig } from "@/data";
import { LEARN_TO_SWIM } from "@/data/classes";
import type { DayInfo } from "./dayType";
import { dowOf, toMinutes } from "./time";

export interface SlotCapacity {
  /** Capacity with the lifeguards expected on duty. */
  capacity: number;
  /** Capacity with the most lifeguards possible on poolside. */
  maxCapacity: number;
  /** At the point in the slot where capacity is lowest. */
  lifeguards: { expected: number; max: number; leisure: number; programmesOpen: boolean };
}

/** Learn to Swim windows for the day, cut to opening hours. */
export function lessonsFor(day: DayInfo): { start: number; end: number }[] {
  if (day.closed) return [];
  const dow = dowOf(day.ymd);
  return LEARN_TO_SWIM.filter((block) => block.days.includes(dow))
    .map((block) => ({ start: Math.max(toMinutes(block.start), day.open), end: Math.min(toMinutes(block.end), day.close) }))
    .filter((block) => block.start < block.end);
}

export function capacityForLifeguards(lifeguards: number, config: LifeguardConfig = LIFEGUARDS): number {
  const table = config.capacityByLifeguards;
  return table[Math.min(Math.max(lifeguards, 0), table.length - 1)];
}

/**
 * Capacity for a time slot. A slot that changes partway (lessons starting, a new
 * roster block) takes the lowest capacity within it, which is what staff can rely on.
 * Busy days (weekends, school holidays, public holidays, teacher-only days) use the weekend roster.
 */
export function slotCapacity(day: DayInfo, start: number, end: number, config: LifeguardConfig = LIFEGUARDS): SlotCapacity {
  const roster = config.roster[day.pattern];
  const lessons = lessonsFor(day);

  const boundaries = [
    ...roster.flatMap((block) => [toMinutes(block.start), toMinutes(block.end)]),
    ...lessons.flatMap((lesson) => [lesson.start, lesson.end]),
  ];
  const moments = [start, ...boundaries.filter((minute) => minute > start && minute < end)];

  const atMoment = (minute: number) => {
    const block = roster.find((candidate) => toMinutes(candidate.start) <= minute && minute < toMinutes(candidate.end)) ?? roster[0];
    const programmesOpen = !lessons.some((lesson) => lesson.start <= minute && minute < lesson.end);
    const away = programmesOpen ? config.programmesPoolLifeguards : 0;
    const leisure = Math.max(0, block.expected - away);
    return {
      capacity: capacityForLifeguards(leisure, config),
      maxCapacity: capacityForLifeguards(Math.max(0, block.max - away), config),
      lifeguards: { expected: block.expected, max: block.max, leisure, programmesOpen },
    };
  };

  const options = moments.map(atMoment);
  const lowest = options.reduce((best, option) => (option.capacity < best.capacity ? option : best));
  return { ...lowest, maxCapacity: Math.min(...options.map((option) => option.maxCapacity)) };
}
