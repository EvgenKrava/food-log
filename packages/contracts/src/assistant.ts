import type { AiRunView } from '@onlytools/ai-chat';
import { z } from 'zod';
import { IsoDateSchema, IsoDateTimeSchema, MealSchema, UlidSchema } from './common.ts';
import { NutrientsSchema } from './nutrients.ts';
import { LocaleSchema } from './profile.ts';

export const ASSISTANT_TEXT_MAX = 1000;

/** The person's own clock: it decides which day and meal "I just ate" means. */
const LocalTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be HH:MM');

export const AssistantRequestSchema = z.object({
  text: z.string().trim().min(1).max(ASSISTANT_TEXT_MAX),
  date: IsoDateSchema,
  time: LocalTimeSchema,
  /** Chosen by the page, so a question sent twice over a bad connection is asked once. */
  requestId: z.string().min(8).max(64).optional(),
  language: LocaleSchema.default('uk'),
});
export type AssistantRequest = z.input<typeof AssistantRequestSchema>;

/** Asks for the assistant's reaction to the weight saved for `date`. */
export const WeightNoteRequestSchema = z.object({
  date: IsoDateSchema,
  language: LocaleSchema.default('uk'),
});
export type WeightNoteRequest = z.input<typeof WeightNoteRequestSchema>;

/** What the assistant really changed in the diary; shown under its reply, so it can't only claim it. */
export const AssistantActionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.enum(['food_added', 'food_changed', 'food_removed']),
    date: IsoDateSchema,
    meal: MealSchema,
    name: z.string(),
    grams: z.number(),
    per100g: NutrientsSchema,
  }),
  z.object({ kind: z.literal('weight_saved'), date: IsoDateSchema, kg: z.number() }),
]);
export type AssistantAction = z.infer<typeof AssistantActionSchema>;

export const AssistantMessageSchema = z.object({
  id: UlidSchema,
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  actions: z.array(AssistantActionSchema),
  createdAt: IsoDateTimeSchema,
});
export type AssistantMessage = z.infer<typeof AssistantMessageSchema>;

/** Oldest first. */
export const AssistantMessagesResponseSchema = z.object({
  messages: z.array(AssistantMessageSchema),
});
export type AssistantMessagesResponse = z.infer<typeof AssistantMessagesResponseSchema>;

/** An answer in the making; `items` are the changes already made. */
export type AssistantRun = AiRunView<AssistantAction>;
export type AssistantRunResponse = { run: AssistantRun | null };
export type AssistantAskResponse = AssistantMessagesResponse & { run: AssistantRun };
