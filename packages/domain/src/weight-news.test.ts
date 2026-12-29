import { describe, expect, it } from 'vitest';
import { weightNews } from './weight-news.ts';

const w = (date: string, kg: number) => ({ date, kg });
const LOSE = { goal: 'lose' as const, heightCm: 180, goalWeightKg: 78 };

describe('weightNews', () => {
  it('compares with the previous and the first weigh-in and counts what is left', () => {
    const news = weightNews([w('2026-12-29', 82.4), w('2026-12-01', 85), w('2026-12-20', 83.6)], '2026-12-29', LOSE);
    expect(news).toEqual({
      date: '2026-12-29',
      kg: 82.4,
      since: { date: '2026-12-20', change: -1.2 },
      start: { date: '2026-12-01', change: -2.6 },
      toGoal: 4.4,
      trend: 'closer',
      underweight: false,
    });
  });

  it('has nothing to compare the first weigh-in with', () => {
    expect(weightNews([w('2026-12-29', 82)], '2026-12-29', LOSE)).toMatchObject({ since: null, start: null, toGoal: 4, trend: 'unknown' });
  });

  it('sees a gain as good for someone who wants to gain', () => {
    const gain = { goal: 'gain' as const, heightCm: 180 };
    expect(weightNews([w('2026-12-20', 70), w('2026-12-29', 71)], '2026-12-29', gain)).toMatchObject({ trend: 'closer', toGoal: null });
    expect(weightNews([w('2026-12-20', 83), w('2026-12-29', 84)], '2026-12-29', LOSE)).toMatchObject({ trend: 'away' });
  });

  it('does not judge without a profile or when nothing changed', () => {
    expect(weightNews([w('2026-12-20', 83), w('2026-12-29', 82)], '2026-12-29', null)?.trend).toBe('unknown');
    expect(weightNews([w('2026-12-20', 83), w('2026-12-29', 83)], '2026-12-29', LOSE)?.trend).toBe('same');
  });

  it('marks the goal reached at it and past it', () => {
    expect(weightNews([w('2026-12-20', 79), w('2026-12-29', 78)], '2026-12-29', LOSE)?.toGoal).toBe(0);
    expect(weightNews([w('2026-12-20', 79), w('2026-12-29', 77.5)], '2026-12-29', LOSE)?.toGoal).toBe(0);
  });

  it('flags a weight below the healthy range', () => {
    expect(weightNews([w('2026-12-20', 60), w('2026-12-29', 58)], '2026-12-29', { goal: 'lose', heightCm: 180 })?.underweight).toBe(true);
  });

  it('ignores later weigh-ins and a missing one', () => {
    expect(weightNews([w('2026-12-10', 84), w('2026-12-15', 83), w('2026-12-29', 80)], '2026-12-15', LOSE)?.since?.change).toBe(-1);
    expect(weightNews([], '2026-12-15', LOSE)).toBeNull();
  });
});
