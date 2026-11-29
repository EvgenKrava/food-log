import { z } from 'zod';
import { GramsSchema, MealSchema } from './common.ts';
import { DiaryEntrySchema } from './diary.ts';
import { Per100gSchema } from './nutrients.ts';
import { SCAN_IMAGE_MAX_BASE64 } from './scan.ts';
import { UploadContentTypeSchema } from './uploads.ts';

/** Most foods one plate photo is split into; also the most a person can log from one photo. */
export const PLATE_ITEMS_MAX = 12;

// What the model reports for one food it sees on a plate or table. The domain cleans it up.
export const PlateGuessSchema = z.object({
  name: z.string(),
  grams: z.number(),
  kcal: z.number(),
  protein: z.number(),
  fat: z.number(),
  carbs: z.number(),
});
export type PlateGuess = z.infer<typeof PlateGuessSchema>;

export const PlateReadingSchema = z.object({
  isFood: z.boolean(),
  items: z.array(PlateGuessSchema),
});
export type PlateReading = z.infer<typeof PlateReadingSchema>;

export const PlateScanRequestSchema = z.object({
  image: z
    .string()
    .min(100)
    .max(SCAN_IMAGE_MAX_BASE64)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'must be base64'),
  mediaType: UploadContentTypeSchema,
  /** What the person already knows, e.g. "borscht with sour cream", to steer the guess. */
  note: z.string().trim().max(200).optional(),
  /** The app's UI language; food names come back in it. */
  language: z.enum(['uk', 'en', 'ru']).default('uk'),
});
export type PlateScanRequest = z.input<typeof PlateScanRequestSchema>;
export type PlateLanguage = z.infer<typeof PlateScanRequestSchema>['language'];

/** One food on the plate: an editable estimate, values per 100 g. */
export const PlateItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  grams: GramsSchema,
  per100g: Per100gSchema,
});
export type PlateItem = z.infer<typeof PlateItemSchema>;

export const PlateScanResponseSchema = z.object({
  items: z.array(PlateItemSchema).min(1).max(PLATE_ITEMS_MAX),
});
export type PlateScanResponse = z.infer<typeof PlateScanResponseSchema>;

/** Logs the foods the person checked; each becomes (or reuses) a private product of theirs. */
export const LogPlateRequestSchema = z.object({
  meal: MealSchema,
  items: z.array(PlateItemSchema).min(1).max(PLATE_ITEMS_MAX),
});
export type LogPlateRequest = z.infer<typeof LogPlateRequestSchema>;

export const LogPlateResponseSchema = z.object({ entries: z.array(DiaryEntrySchema) });
export type LogPlateResponse = z.infer<typeof LogPlateResponseSchema>;
