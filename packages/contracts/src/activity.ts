import { z } from 'zod';
import { IsoDateSchema, IsoDateTimeSchema, dateRangeQuerySchema } from './common.ts';

/** More active energy than anyone burns in a day; anything above it is a misread number. */
export const BURNED_KCAL_MAX = 10_000;
export const MOVE_GOAL_MIN = 50;
export const MOVE_GOAL_MAX = 3000;
export const MOVE_GOAL_DEFAULT = 400;

export const PutMoveGoalRequestSchema = z.object({
  goalKcal: z.number().int().min(MOVE_GOAL_MIN).max(MOVE_GOAL_MAX),
});

/** Who gave the day's number; a day without it was typed in by hand. */
export const BurnedSourceSchema = z.enum(['manual', 'google']);
export type BurnedSource = z.infer<typeof BurnedSourceSchema>;

/** Active calories of one day, typed in by the person. */
export const PutBurnedRequestSchema = z.object({
  kcal: z.number().int().min(0).max(BURNED_KCAL_MAX),
});

export const BurnedDaySchema = z.object({
  date: IsoDateSchema,
  kcal: z.number().min(0).max(BURNED_KCAL_MAX),
  updatedAt: IsoDateTimeSchema,
  source: BurnedSourceSchema.optional(),
});
export type BurnedDay = z.infer<typeof BurnedDaySchema>;

export const ActivityQuerySchema = dateRangeQuerySchema(31);

export const ActivityResponseSchema = z.object({
  goalKcal: z.number(),
  days: z.array(BurnedDaySchema),
});
export type ActivityResponse = z.infer<typeof ActivityResponseSchema>;

/** The burned ring of one day; kcal is null until the person has entered it. */
export const DayBurnedSchema = z.object({
  kcal: z.number().nullable(),
  goalKcal: z.number(),
  source: BurnedSourceSchema.optional(),
});
export type DayBurned = z.infer<typeof DayBurnedSchema>;
