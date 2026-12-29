import { describe, expect, it } from 'vitest';
import { dateInZone, readBurnedKcal } from './burned.ts';

describe('readBurnedKcal', () => {
  it.each([
    [512.4, 512],
    ['512.3', 512],
    ['512,345', 512],
    ['0,8', 1],
    ['1 234,5', 1235],
    ['1\u00a0234,5 ккал', 1235],
    ['1,234.5 kcal', 1235],
    ['1.234,5', 1235],
    ['1,234', 1234],
    ['12,345', 12],
    ['1,2\n3,4\n5', 10],
    [0, 0],
  ])('reads %j as %d', (value, kcal) => {
    expect(readBurnedKcal({ kcal: value })).toBe(kcal);
  });

  it('forgives the field name', () => {
    expect(readBurnedKcal({ 'Kcal ': 300 })).toBe(300);
    expect(readBurnedKcal({ energy: 300 })).toBe(300);
    expect(readBurnedKcal({ energy: 300, other: 1 })).toBeNull();
  });

  it.each([null, [], 'x', {}, { kcal: '' }, { kcal: 'none' }, { kcal: -5 }, { kcal: 99_999 }, { kcal: '29 Dec 2026' }, { kcal: null }])(
    'rejects %j',
    (body) => expect(readBurnedKcal(body)).toBeNull(),
  );
});

describe('dateInZone', () => {
  it('uses the phone’s own day', () => {
    const at = new Date('2026-12-28T22:30:00Z');
    expect(dateInZone(at, 'Europe/Kyiv')).toBe('2026-12-29');
    expect(dateInZone(at, 'UTC')).toBe('2026-12-28');
  });
});
