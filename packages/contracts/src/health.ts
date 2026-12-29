import { z } from 'zod';
import { IsoDateSchema, IsoDateTimeSchema } from './common.ts';

/** How far back a sync reads: the week the burned-calories page shows. */
export const HEALTH_SYNC_DAYS = 7;

/** Where the burned calories come from; `expired` means Google wants the person to sign in again. */
export const HealthStateSchema = z.enum(['off', 'connected', 'expired']);
export type HealthState = z.infer<typeof HealthStateSchema>;

export const HealthStatusSchema = z.object({
  /** null while FoodLog has no Google Health key: the connect button stays hidden. */
  clientId: z.string().nullable(),
  state: HealthStateSchema,
  syncedAt: IsoDateTimeSchema.nullable(),
});
export type HealthStatus = z.infer<typeof HealthStatusSchema>;

/** The code Google sent the browser back with, and the address it was sent to. */
export const HealthConnectRequestSchema = z.object({
  code: z.string().min(1).max(2048),
  redirectUri: z.url().max(300),
});
export type HealthConnectRequest = z.infer<typeof HealthConnectRequestSchema>;

/** `today` is the person's own calendar day; the server does not know their time zone. */
export const HealthSyncRequestSchema = z.object({ today: IsoDateSchema });
export type HealthSyncRequest = z.infer<typeof HealthSyncRequestSchema>;

export const HealthSyncResponseSchema = z.object({
  state: HealthStateSchema,
  /** Days whose number changed. */
  changed: z.number().int().min(0),
});
export type HealthSyncResponse = z.infer<typeof HealthSyncResponseSchema>;
