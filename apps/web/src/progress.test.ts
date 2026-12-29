import { describe, expect, it } from 'vitest';
import { bodyPath, bmiOf } from './body';
import { shiftDate } from './format';
import { dayNumber, goalShare, onTarget, streak, weightAt } from './progress';

const prev = (d: string) => shiftDate(d, -1);

describe('weightAt', () => {
  const entries = [{ date: '2026-12-01', kg: 90 }, { date: '2026-12-11', kg: 88 }, { date: '2026-12-21', kg: 89 }];
  it('returns weigh-ins and the line between them', () => {
    expect(weightAt(entries, dayNumber('2026-12-01'))).toBe(90);
    expect(weightAt(entries, dayNumber('2026-12-06'))).toBeCloseTo(89);
    expect(weightAt(entries, dayNumber('2026-12-16'))).toBeCloseTo(88.5);
  });
  it('holds the ends', () => {
    expect(weightAt(entries, dayNumber('2026-11-01'))).toBe(90);
    expect(weightAt(entries, dayNumber('2026-12-29'))).toBe(89);
    expect(weightAt([], 0)).toBeNull();
  });
});

describe('goalShare', () => {
  it('works for losing and gaining, and stays within 0 and 1', () => {
    expect(goalShare(90, 85, 80)).toBeCloseTo(0.5);
    expect(goalShare(60, 63, 66)).toBeCloseTo(0.5);
    expect(goalShare(90, 92, 80)).toBe(0);
    expect(goalShare(90, 78, 80)).toBe(1);
    expect(goalShare(80, 80, 80)).toBe(1);
  });
});

describe('streak', () => {
  it('counts back from today, or from yesterday while today is empty', () => {
    expect(streak(new Set(['2026-12-29', '2026-12-28', '2026-12-26']), '2026-12-29', prev)).toBe(2);
    expect(streak(new Set(['2026-12-28', '2026-12-27']), '2026-12-29', prev)).toBe(2);
    expect(streak(new Set(['2026-12-27']), '2026-12-29', prev)).toBe(0);
  });
});

describe('onTarget', () => {
  it('allows 10% to either side', () => {
    const day = (kcal: number) => ({ kcal, protein: 0, fat: 0, carbs: 0 });
    expect(onTarget(day(2150), 2000)).toBe(true);
    expect(onTarget(day(1700), 2000)).toBe(false);
    expect(onTarget(day(2300), 2000)).toBe(false);
  });
});

describe('bodyPath', () => {
  it('is a closed path without broken numbers that changes with weight', () => {
    const slim = bodyPath({ sex: 'male', bmi: bmiOf(75, 180) });
    const wide = bodyPath({ sex: 'male', bmi: bmiOf(100, 180) });
    expect(slim).toMatch(/^M[^NIa-z]+Z$/);
    expect(wide).not.toBe(slim);
  });
  it('stops growing past the extremes', () => {
    expect(bodyPath({ sex: 'female', bmi: 60 })).toBe(bodyPath({ sex: 'female', bmi: 80 }));
  });
});
