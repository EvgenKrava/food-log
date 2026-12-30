import type { Sex, WeightEntry } from '@foodlog/contracts';
import { dayNumber, weightAt } from './progress';

export type Person = { sex: Sex; heightCm: number; age: number };

const FAT_PCT_MIN = 4;
const FAT_PCT_MAX = 62;
/** Of each kilo gained or lost, about a quarter is not fat. */
const LEAN_SHARE_OF_CHANGE = 0.25;

const leanFrom = (kg: number, fatPct: number) => kg * (1 - Math.min(FAT_PCT_MAX, Math.max(FAT_PCT_MIN, fatPct)) / 100);
export const fatPctOf = (kg: number, leanKg: number): number => (1 - leanKg / kg) * 100;

/** Body fat from weight and height when nobody measured it (Deurenberg, 1991). It cannot see muscle. */
export function usualFatPct(kg: number, { sex, heightCm, age }: Person): number {
  const bmi = kg / (heightCm / 100) ** 2;
  return Math.min(FAT_PCT_MAX, Math.max(FAT_PCT_MIN, 1.2 * bmi + 0.23 * age - (sex === 'male' ? 16.2 : 5.4)));
}

const carried = (leanKg: number, fromKg: number, kg: number) => {
  const lean = leanKg + LEAN_SHARE_OF_CHANGE * (kg - fromKg);
  return leanFrom(kg, fatPctOf(kg, lean));
};

/**
 * Lean mass on a day at the weight `kg`. Between two body fat records it is a straight line; before the
 * first and after the last one it is carried on with the weight; without any it is the usual one.
 */
export function leanAt(entries: readonly WeightEntry[], day: number, kg: number, person: Person): number {
  const known = entries.flatMap((e) =>
    e.bodyFatPct === undefined ? [] : [{ day: dayNumber(e.date), kg: e.kg, lean: leanFrom(e.kg, e.bodyFatPct) }],
  );
  const next = known.find((k) => k.day >= day);
  const before = known.findLast((k) => k.day <= day);
  if (before && next) {
    if (before.day === next.day) return carried(before.lean, before.kg, kg);
    return before.lean + ((next.lean - before.lean) * (day - before.day)) / (next.day - before.day);
  }
  const only = before ?? next;
  return only ? carried(only.lean, only.kg, kg) : leanFrom(kg, usualFatPct(kg, person));
}

/** Lean mass expected at the goal weight, starting from today's body. */
export const leanAtGoal = (nowKg: number, nowLean: number, goalKg: number): number => carried(nowLean, nowKg, goalKg);

/** The day's weight split into fat and the rest. */
export function compositionAt(entries: readonly WeightEntry[], day: number, person: Person): { kg: number; lean: number } | null {
  const kg = weightAt(entries, day);
  return kg === null ? null : { kg, lean: leanAt(entries, day, kg, person) };
}
