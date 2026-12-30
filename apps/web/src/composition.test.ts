import { describe, expect, it } from 'vitest';
import { bodyPath, muscleLines, type BodyShape } from './body';
import { compositionAt, fatPctOf, leanAt, leanAtGoal, usualFatPct, type Person } from './composition';
import { dayNumber } from './progress';

const man: Person = { sex: 'male', heightCm: 180, age: 34 };
const day = dayNumber;

describe('body composition', () => {
  it('uses the usual body fat until one is recorded', () => {
    const kg = 80;
    expect(fatPctOf(kg, leanAt([{ date: '2026-12-01', kg }], day('2026-12-01'), kg, man))).toBeCloseTo(usualFatPct(kg, man));
    expect(usualFatPct(kg, { ...man, sex: 'female' })).toBeGreaterThan(usualFatPct(kg, man));
  });

  it('takes the recorded body fat on its day', () => {
    const c = compositionAt([{ date: '2026-12-01', kg: 100, bodyFatPct: 30 }], day('2026-12-01'), man);
    expect(c?.lean).toBeCloseTo(70);
  });

  it('carries a record on: most of a weight change is fat', () => {
    const entries = [{ date: '2026-12-01', kg: 100, bodyFatPct: 30 }, { date: '2026-12-21', kg: 96 }];
    expect(compositionAt(entries, day('2026-12-21'), man)?.lean).toBeCloseTo(69);
    expect(leanAtGoal(100, 70, 80)).toBeCloseTo(65);
  });

  it('draws a line between two records', () => {
    const entries = [{ date: '2026-12-01', kg: 90, bodyFatPct: 20 }, { date: '2026-12-21', kg: 90, bodyFatPct: 10 }];
    expect(compositionAt(entries, day('2026-12-11'), man)?.lean).toBeCloseTo(76.5);
  });

  it('never leaves a body without fat', () => {
    expect(fatPctOf(50, leanAtGoal(100, 90, 50))).toBeCloseTo(4);
  });
});

describe('silhouette', () => {
  const shape = (fatPct: number, bmi = 27): BodyShape => ({ sex: 'male', fat: (bmi * fatPct) / 100, lean: bmi * (1 - fatPct / 100) });

  it('is a closed path without broken numbers', () => {
    for (const pct of [4, 20, 60]) expect(bodyPath(shape(pct))).toMatch(/^M[^NIa-z]+Z$/);
  });
  it('differs for the same weight with other muscle', () => {
    expect(bodyPath(shape(12))).not.toBe(bodyPath(shape(32)));
  });
  it('stops growing past the extremes', () => {
    expect(bodyPath({ sex: 'female', fat: 30, lean: 30 })).toBe(bodyPath({ sex: 'female', fat: 50, lean: 40 }));
  });
  it('shows muscles only on a lean body', () => {
    expect(muscleLines(shape(10)).strength).toBe(1);
    expect(muscleLines(shape(30)).strength).toBe(0);
  });
});
