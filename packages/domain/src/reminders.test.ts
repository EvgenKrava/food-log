import { describe, expect, it } from 'vitest';
import { reminderMeal } from './reminders.ts';

describe('reminderMeal', () => {
  it.each([
    // Kyiv is UTC+2 in winter and UTC+3 in summer: the reminder stays at the same local hour.
    ['2026-12-29T07:00:00Z', 'Europe/Kyiv', 'breakfast'],
    ['2026-07-01T06:00:00Z', 'Europe/Kyiv', 'breakfast'],
    ['2026-07-01T07:00:00Z', 'Europe/Kyiv', null],
    ['2026-12-29T12:00:41Z', 'Europe/Kyiv', 'lunch'],
    ['2026-12-29T17:00:00Z', 'Europe/Kyiv', 'dinner'],
    ['2026-12-29T18:00:00Z', 'Europe/Kyiv', null],
    ['2026-12-29T22:00:00Z', 'Europe/Kyiv', null],
    ['2026-12-29T14:00:00Z', 'America/New_York', 'breakfast'],
    // Half-hour zones get it at half past, still once.
    ['2026-12-29T04:00:00Z', 'Asia/Kolkata', 'breakfast'],
  ])('%s in %s → %s', (now, zone, meal) => {
    expect(reminderMeal(new Date(now), zone)).toBe(meal);
  });
});
