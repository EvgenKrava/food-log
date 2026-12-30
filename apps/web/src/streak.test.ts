import { describe, expect, it } from 'vitest';
import { shiftDate } from './format';
import { countBack } from './streak';

const lastDays = (last: string, n: number) => new Set(Array.from({ length: n }, (_, i) => shiftDate(last, -i)));
const reader = (all: ReadonlySet<string>) => async (from: string, to: string) => new Set([...all].filter((d) => d >= from && d <= to));

describe('countBack', () => {
  it('counts past one window and stops at the first gap', async () => {
    const last = '2026-11-29';
    for (const n of [0, 1, 30, 31, 32, 62, 100]) {
      const all = new Set([...lastDays(last, n), shiftDate(last, -n - 1)]);
      expect(await countBack(last, reader(all))).toBe(n);
    }
  });
});
