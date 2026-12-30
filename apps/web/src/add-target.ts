import { MealSchema, type Meal } from '@foodlog/contracts';

/** Where a picked food goes: a new entry in a meal, or the place of an entry that is already there. */
export type AddTarget = { date: string; meal: Meal | null; replace: { id: string; grams: number } | null };

export function readTarget(query: URLSearchParams, today: string): AddTarget {
  const id = query.get('replace');
  const grams = Number(query.get('grams'));
  return {
    date: query.get('date') ?? today,
    meal: MealSchema.safeParse(query.get('meal')).data ?? null,
    replace: id ? { id, grams: grams > 0 ? grams : 100 } : null,
  };
}

/** The same target as a query string, to carry it from screen to screen. */
export function targetQuery({ date, meal, replace }: AddTarget): string {
  return new URLSearchParams({
    date,
    ...(meal ? { meal } : {}),
    ...(replace ? { replace: replace.id, grams: String(replace.grams) } : {}),
  }).toString();
}
