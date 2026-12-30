import { daysInclusive, type IsoDate, type Meal } from '@foodlog/contracts';

/** Local hours of the "have you logged it?" reminders. */
export const REMINDER_HOURS: Readonly<Record<number, Meal>> = { 9: 'breakfast', 14: 'lunch', 19: 'dinner' };

/** The meal to remind about in the hour `now` falls into in `timeZone`, or null when it is not time. */
export function reminderMeal(now: Date, timeZone: string): Meal | null {
  return REMINDER_HOURS[localHour(now, timeZone)] ?? null;
}

/** The weight reminder comes with the morning one. */
const WEIGHT_HOUR = 9;

export type WeightReminder = 'days' | 'week';

/**
 * Three days after the last weight entry, then every full week without one. `last` is null for
 * someone who has never logged a weight: they are not tracking it, so they are left alone.
 */
export function weightReminder(now: Date, timeZone: string, last: IsoDate | null): WeightReminder | null {
  if (!last || !isWeightHour(now, timeZone)) return null;
  const days = daysInclusive(last, localToday(now, timeZone)) - 1;
  if (days === 3) return 'days';
  return days > 0 && days % 7 === 0 ? 'week' : null;
}

/** Whether a weight reminder can be due at all, so the last weight is read only once a day. */
export const isWeightHour = (now: Date, timeZone: string) => localHour(now, timeZone) === WEIGHT_HOUR;

/** The calendar date in `timeZone`, the one diary entries are filed under. */
export const localToday = (now: Date, timeZone: string): IsoDate =>
  new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' }).format(now);

function localHour(now: Date, timeZone: string): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now));
}
