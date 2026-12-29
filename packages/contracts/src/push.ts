import { z } from 'zod';

const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

// Push services only accept https; the API calls this URL, so nothing else is allowed in.
export const PushEndpointSchema = z.url({ protocol: /^https$/ }).max(1000);

/** The browser's PushSubscription.toJSON(), plus what the reminder needs: its language and local time. */
export const PushSubscriptionSchema = z.object({
  endpoint: PushEndpointSchema,
  keys: z.object({ p256dh: z.string().min(1).max(300), auth: z.string().min(1).max(100) }),
  locale: z.enum(['uk', 'en', 'ru']),
  timeZone: z.string().max(64).refine(isTimeZone, 'must be an IANA time zone'),
});
export type PushSubscriptionRequest = z.infer<typeof PushSubscriptionSchema>;

export const PushUnsubscribeSchema = z.object({ endpoint: PushEndpointSchema });

export type PushKeyResponse = { publicKey: string };

/** What the service worker shows. */
export const PushMessageSchema = z.object({ title: z.string(), body: z.string(), url: z.string().startsWith('/') });
export type PushMessage = z.infer<typeof PushMessageSchema>;
