import { z } from 'zod';
import { IsoDateSchema, IsoDateTimeSchema, dateRangeQuerySchema } from './common.ts';

/** More active energy than anyone burns in a day; anything above it is a misread number. */
export const BURNED_KCAL_MAX = 10_000;
export const MOVE_GOAL_MIN = 50;
export const MOVE_GOAL_MAX = 3000;
export const MOVE_GOAL_DEFAULT = 400;

const isTimeZone = (value: string) => {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

/** The phone's time zone decides which day a total belongs to. */
export const ConnectActivityRequestSchema = z.object({
  timeZone: z.string().min(1).max(64).refine(isTimeZone, { message: 'unknown time zone' }),
});

/** The write-only key of the address the iPhone shortcut posts to. */
export const ActivityTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/);
export const ConnectActivityResponseSchema = z.object({ token: ActivityTokenSchema });
export type ConnectActivityResponse = z.infer<typeof ConnectActivityResponseSchema>;

export const PutMoveGoalRequestSchema = z.object({
  goalKcal: z.number().int().min(MOVE_GOAL_MIN).max(MOVE_GOAL_MAX),
});

export const BurnedDaySchema = z.object({
  date: IsoDateSchema,
  kcal: z.number().min(0).max(BURNED_KCAL_MAX),
  updatedAt: IsoDateTimeSchema,
});
export type BurnedDay = z.infer<typeof BurnedDaySchema>;

export const ActivityQuerySchema = dateRangeQuerySchema(31);

export const ActivityResponseSchema = z.object({
  connected: z.boolean(),
  goalKcal: z.number(),
  days: z.array(BurnedDaySchema),
});
export type ActivityResponse = z.infer<typeof ActivityResponseSchema>;

/** The burned ring of one day; kcal is null until the phone has sent that day. */
export const DayBurnedSchema = z.object({
  kcal: z.number().nullable(),
  goalKcal: z.number(),
  updatedAt: IsoDateTimeSchema.nullable(),
});
export type DayBurned = z.infer<typeof DayBurnedSchema>;
