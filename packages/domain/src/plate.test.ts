import { describe, expect, it } from 'vitest';
import { PLATE_ITEMS_MAX, Per100gSchema } from '@foodlog/contracts';
import { normalizePlate, plateNameKey, roundPortion } from './plate.ts';

const guess = { name: 'Гречка', grams: 152, kcal: 110, protein: 4.23, fat: 1.1, carbs: 21.04 };

describe('normalizePlate', () => {
  it('rounds portions and values', () => {
    const r = normalizePlate({ isFood: true, items: [guess] });
    expect(r).toEqual({
      ok: true,
      items: [
        { name: 'Гречка', grams: 150, per100g: { kcal: 110, protein: 4.2, fat: 1.1, carbs: 21 } },
      ],
    });
  });

  it('rejects photos without food', () => {
    expect(normalizePlate({ isFood: false, items: [guess] })).toEqual({
      ok: false,
      code: 'SCAN_UNREADABLE',
    });
    expect(normalizePlate({ isFood: true, items: [] })).toEqual({
      ok: false,
      code: 'SCAN_UNREADABLE',
    });
  });

  it('drops foods without a name or a portion', () => {
    const r = normalizePlate({
      isFood: true,
      items: [
        { ...guess, name: '  ' },
        { ...guess, grams: 0 },
        { ...guess, grams: Number.NaN },
        { ...guess, name: ' Салат ' },
      ],
    });
    expect(r.ok && r.items.map((i) => i.name)).toEqual(['Салат']);
  });

  it('scales macros that overshoot 100 g and clamps kcal', () => {
    const r = normalizePlate({
      isFood: true,
      items: [{ ...guess, kcal: 1200, protein: 60, fat: 50, carbs: 33.3 }],
    });
    if (!r.ok) throw new Error('expected items');
    const p = r.items[0]?.per100g;
    if (!p) throw new Error('expected an item');
    expect(p.kcal).toBe(900);
    expect(p.protein + p.fat + p.carbs).toBeLessThanOrEqual(100);
    expect(Per100gSchema.safeParse(p).success).toBe(true);
  });

  it('treats negative values as zero and derives missing kcal from macros', () => {
    const r = normalizePlate({
      isFood: true,
      items: [{ ...guess, kcal: 0, protein: -3, fat: 10, carbs: 10 }],
    });
    expect(r.ok && r.items[0]?.per100g).toEqual({ kcal: 130, protein: 0, fat: 10, carbs: 10 });
  });

  it(`keeps at most ${PLATE_ITEMS_MAX} foods`, () => {
    const r = normalizePlate({ isFood: true, items: Array(PLATE_ITEMS_MAX + 3).fill(guess) });
    expect(r.ok && r.items.length).toBe(PLATE_ITEMS_MAX);
  });
});

describe('roundPortion', () => {
  it('rounds to 5 g, keeps small amounts exact and stays within limits', () => {
    expect(roundPortion(152)).toBe(150);
    expect(roundPortion(12.4)).toBe(12);
    expect(roundPortion(0.2)).toBe(1);
    expect(roundPortion(99999)).toBe(5000);
  });
});

describe('plateNameKey', () => {
  it('ignores case and extra spaces', () => {
    expect(plateNameKey('  Борщ   червоний ')).toBe(plateNameKey('борщ червоний'));
  });
});
