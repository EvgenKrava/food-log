import { describe, expect, it } from 'vitest';
import { drawBody, type BodyShape } from './body';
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

  it('has no broken numbers and closed outlines', () => {
    for (const sex of ['male', 'female'] as const) {
      for (const pct of [4, 20, 60]) {
        const body = drawBody({ ...shape(pct), sex });
        expect(body.outline).toMatch(/^M[^NIa-z]+Z$/);
        expect(body.details + body.muscles).not.toMatch(/NaN|Infinity/);
      }
    }
  });
  it('keeps the arms clear of the body at any fat and muscle', () => {
    // Points at the height of the elbow: outside of the arm, inside of the arm, waist.
    const across = (path: string) =>
      [...path.matchAll(/ (\d+\.\d) (\d+\.\d)(?=[CZ])/g)].filter((m) => Math.abs(Number(m[2]) - 167) <= 3).map((m) => Number(m[1])).filter((x) => x > 110).sort((a, b) => b - a);
    for (const fat of [1, 6, 14, 24]) {
      for (const lean of [14, 19, 26]) {
        const [outer = 0, inner = 0, waist = 0] = across(drawBody({ sex: 'male', fat, lean }).outline);
        expect(outer - inner).toBeGreaterThan(6);
        expect(inner - waist).toBeGreaterThan(2);
      }
    }
  });
  it('differs for the same weight with other muscle', () => {
    expect(drawBody(shape(12)).outline).not.toBe(drawBody(shape(32)).outline);
  });
  it('stops growing past the extremes', () => {
    expect(drawBody({ sex: 'female', fat: 30, lean: 30 }).outline).toBe(drawBody({ sex: 'female', fat: 50, lean: 40 }).outline);
  });
  it('shows muscles only on a lean body', () => {
    expect(drawBody(shape(10)).definition).toBe(1);
    expect(drawBody(shape(30)).definition).toBe(0);
  });
});
