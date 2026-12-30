import { z } from 'zod';
import { IsoDateSchema, dateRangeQuerySchema } from './common.ts';

export const WEIGHT_KG_MIN = 20;
export const WEIGHT_KG_MAX = 400;

export const BODY_FAT_MIN = 3;
export const BODY_FAT_MAX = 65;
const BodyFatSchema = z.number().min(BODY_FAT_MIN).max(BODY_FAT_MAX);

export const PutWeightRequestSchema = z.object({
  kg: z.number().min(WEIGHT_KG_MIN).max(WEIGHT_KG_MAX),
  /** Left out: the one saved for this day stays. null: remove it. */
  bodyFatPct: BodyFatSchema.nullable().optional(),
});

export const WeightEntrySchema = z.object({ date: IsoDateSchema, kg: z.number(), bodyFatPct: z.number().optional() });
export type WeightEntry = z.infer<typeof WeightEntrySchema>;

export const WeightQuerySchema = dateRangeQuerySchema(366);

export const WeightListResponseSchema = z.object({ entries: z.array(WeightEntrySchema) });
