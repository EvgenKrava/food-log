import { describe, expect, it } from 'vitest';
import { readTarget, targetQuery } from './add-target';

const read = (q: string) => readTarget(new URLSearchParams(q), '2026-12-30');

describe('add target', () => {
  it('is today and a new entry by default', () => {
    expect(read('')).toEqual({ date: '2026-12-30', meal: null, replace: null });
  });

  it('survives the way from screen to screen', () => {
    const target = { date: '2026-12-29', meal: 'lunch' as const, replace: { id: '01HX', grams: 62.5 } };
    expect(read(targetQuery(target))).toEqual(target);
  });

  it('ignores a broken meal and broken grams', () => {
    expect(read('meal=brunch&replace=01HX&grams=abc')).toEqual({ date: '2026-12-30', meal: null, replace: { id: '01HX', grams: 100 } });
  });
});
