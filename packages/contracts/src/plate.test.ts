import { describe, expect, it } from 'vitest';
import { LogPlateRequestSchema, PLATE_ITEMS_MAX, PlateScanRequestSchema } from './plate.ts';

const item = { name: 'Борщ', grams: 300, per100g: { kcal: 50, protein: 2, fat: 2.5, carbs: 5 } };

describe('PlateScanRequestSchema', () => {
  it('accepts a base64 JPEG with an optional note', () => {
    const image = 'A'.repeat(200);
    expect(
      PlateScanRequestSchema.safeParse({ image, mediaType: 'image/jpeg', note: ' зі сметаною ' })
        .data?.note,
    ).toBe('зі сметаною');
  });

  it('rejects text that is not base64', () => {
    expect(
      PlateScanRequestSchema.safeParse({ image: '<script>'.repeat(30), mediaType: 'image/jpeg' })
        .success,
    ).toBe(false);
  });
});

describe('LogPlateRequestSchema', () => {
  it('accepts edited items', () => {
    expect(LogPlateRequestSchema.safeParse({ meal: 'lunch', items: [item] }).success).toBe(true);
  });

  it('rejects empty names, zero grams, impossible macros and too many items', () => {
    const bad = (patch: object) =>
      LogPlateRequestSchema.safeParse({ meal: 'lunch', items: [{ ...item, ...patch }] }).success;
    expect(bad({ name: '  ' })).toBe(false);
    expect(bad({ grams: 0 })).toBe(false);
    expect(bad({ per100g: { kcal: 50, protein: 60, fat: 30, carbs: 20 } })).toBe(false);
    expect(LogPlateRequestSchema.safeParse({ meal: 'lunch', items: [] }).success).toBe(false);
    expect(
      LogPlateRequestSchema.safeParse({
        meal: 'lunch',
        items: Array(PLATE_ITEMS_MAX + 1).fill(item),
      }).success,
    ).toBe(false);
  });
});
