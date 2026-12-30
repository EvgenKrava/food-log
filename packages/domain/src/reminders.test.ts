import { describe, expect, it } from 'vitest';
import { localToday, reminderMeal, weightReminder } from './reminders.ts';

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

describe('weightReminder', () => {
  const nine = new Date('2026-12-29T07:00:20Z'); // 9:00 in Kyiv
  it.each([
    ['2026-12-29', null],
    ['2026-12-27', null],
    ['2026-12-26', 'days'],
    ['2026-12-25', null],
    ['2026-12-22', 'week'],
    ['2026-12-21', null],
    ['2026-12-15', 'week'],
    ['2026-12-30', null], // logged ahead
    [null, null],
  ])('last weight on %s → %s', (last, expected) => {
    expect(weightReminder(nine, 'Europe/Kyiv', last)).toBe(expected);
  });

  it('comes only with the morning reminder, and counts days by the local calendar', () => {
    expect(weightReminder(new Date('2026-12-29T12:00:00Z'), 'Europe/Kyiv', '2026-12-26')).toBeNull();
    // 9:00 on the 30th in Auckland is still the 29th in UTC.
    expect(weightReminder(new Date('2026-12-29T20:00:00Z'), 'Pacific/Auckland', '2026-12-27')).toBe('days');
  });
});

describe('localToday', () => {
  it('is the date on the person’s own calendar', () => {
    const now = new Date('2026-12-29T23:30:00Z');
    expect(localToday(now, 'Europe/Kyiv')).toBe('2026-12-30');
    expect(localToday(now, 'America/New_York')).toBe('2026-12-29');
  });
});
