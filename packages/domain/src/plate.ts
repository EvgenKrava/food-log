import {
  GRAMS_MAX,
  PLATE_ITEMS_MAX,
  type PlateGuess,
  type PlateItem,
  type PlateReading,
} from '@foodlog/contracts';
import { kcalFromMacros } from './nutrition.ts';

export type PlateNormalization =
  { ok: true; items: PlateItem[] } | { ok: false; code: 'SCAN_UNREADABLE' };

const round1 = (value: number): number => Math.round(value * 10) / 10;
const amount = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);

/** Portions are guesses, so they read better rounded: to 5 g, or 1 g for small amounts. */
export function roundPortion(grams: number): number {
  const rounded = grams >= 20 ? Math.round(grams / 5) * 5 : Math.round(grams);
  return Math.min(GRAMS_MAX, Math.max(1, rounded));
}

function toItem(guess: PlateGuess): PlateItem | null {
  const name = guess.name.trim().slice(0, 120).trim();
  if (name === '' || !Number.isFinite(guess.grams) || guess.grams <= 0) return null;
  let protein = amount(guess.protein);
  let fat = amount(guess.fat);
  let carbs = amount(guess.carbs);
  // A food can't be more than 100 g of macros per 100 g; scale an overshoot back proportionally.
  const macros = protein + fat + carbs;
  if (macros > 100) {
    const k = 100 / macros;
    protein *= k;
    fat *= k;
    carbs *= k;
  }
  protein = round1(protein);
  fat = round1(fat);
  carbs = round1(carbs);
  // Rounding up can still overshoot 100 by a tenth; take it off the largest macro.
  const over = round1(protein + fat + carbs - 100);
  if (over > 0) {
    if (carbs >= protein && carbs >= fat) carbs = round1(carbs - over);
    else if (protein >= fat) protein = round1(protein - over);
    else fat = round1(fat - over);
  }
  const stated = amount(guess.kcal);
  const kcal = Math.round(
    Math.min(900, stated > 0 ? stated : kcalFromMacros({ protein, fat, carbs })),
  );
  return { name, grams: roundPortion(guess.grams), per100g: { kcal, protein, fat, carbs } };
}

// The model estimates what it sees; this keeps only foods with a name and a portion, and makes
// the numbers fit the per-100 g rules so the person edits sensible values.
export function normalizePlate(reading: PlateReading): PlateNormalization {
  if (!reading.isFood) return { ok: false, code: 'SCAN_UNREADABLE' };
  const items = reading.items
    .map(toItem)
    .filter((i): i is PlateItem => i !== null)
    .slice(0, PLATE_ITEMS_MAX);
  return items.length ? { ok: true, items } : { ok: false, code: 'SCAN_UNREADABLE' };
}

/** Case- and space-insensitive key used to reuse a person's earlier product of the same name. */
export function plateNameKey(name: string): string {
  return name.trim().toLocaleLowerCase('uk').replace(/\s+/g, ' ');
}
