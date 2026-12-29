import type { Nutrients, WeightEntry } from '@foodlog/contracts';

const DAY_MS = 86_400_000;
export const dayNumber = (date: string): number => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);

/** Weight on a day, drawn as a straight line between two weigh-ins. `entries` go from old to new. */
export function weightAt(entries: readonly WeightEntry[], day: number): number | null {
  const first = entries[0];
  if (!first) return null;
  let before = first;
  for (const e of entries) {
    const d = dayNumber(e.date);
    if (d >= day) {
      const from = dayNumber(before.date);
      if (d === from || day <= from) return before.kg;
      return before.kg + ((e.kg - before.kg) * (day - from)) / (d - from);
    }
    before = e;
  }
  return before.kg;
}

/** How much of the way from the first weight to the goal is done, 0 to 1. */
export function goalShare(start: number, now: number, goal: number): number {
  if (start === goal) return Math.abs(now - goal) < 0.05 ? 1 : 0;
  return Math.min(1, Math.max(0, (now - start) / (goal - start)));
}

/** Days in a row with records. Today does not break the row until it is over. */
export function streak(logged: ReadonlySet<string>, today: string, previous: (date: string) => string): number {
  let day = logged.has(today) ? today : previous(today);
  let n = 0;
  while (logged.has(day)) {
    n += 1;
    day = previous(day);
  }
  return n;
}

/** Within 10% of the day's calories, to either side. */
export const onTarget = (totals: Nutrients, kcal: number): boolean => kcal > 0 && Math.abs(totals.kcal / kcal - 1) <= 0.1;
