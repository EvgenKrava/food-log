import type { Meal } from '@foodlog/contracts';

/** Local hours of the "have you logged it?" reminders. */
export const REMINDER_HOURS: Readonly<Record<number, Meal>> = { 9: 'breakfast', 14: 'lunch', 19: 'dinner' };

/** The meal to remind about in the hour `now` falls into in `timeZone`, or null when it is not time. */
export function reminderMeal(now: Date, timeZone: string): Meal | null {
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now);
  return REMINDER_HOURS[Number(hour)] ?? null;
}
