import webpush, { WebPushError } from 'web-push';
import type { PushMessage } from '@foodlog/contracts';
import type { PushSender, StoredPushDevice } from './ports.ts';

export type VapidKeys = { publicKey: string; privateKey: string };

/** Parses the SSM parameter scripts/ensure-push-keys.mjs creates. */
export function parseVapidKeys(json: string | undefined): VapidKeys {
  const v = JSON.parse(json ?? '{}') as Partial<VapidKeys>;
  if (!v.publicKey || !v.privateKey) throw new Error('push keys are not configured');
  return { publicKey: v.publicKey, privateKey: v.privateKey };
}

export class WebPushSender implements PushSender {
  private readonly keys: () => Promise<VapidKeys>;
  private readonly subject: string;
  constructor(keys: () => Promise<VapidKeys>, subject: string) {
    this.keys = keys;
    this.subject = subject;
  }

  async send(device: StoredPushDevice, message: PushMessage): Promise<'sent' | 'gone'> {
    try {
      await webpush.sendNotification({ endpoint: device.endpoint, keys: device.keys }, JSON.stringify(message), {
        vapidDetails: { subject: this.subject, ...(await this.keys()) },
        // A phone that was off gets the reminder only while it still makes sense.
        TTL: 3 * 3600,
        urgency: 'high',
        timeout: 8000,
      });
      return 'sent';
    } catch (err) {
      if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) return 'gone';
      throw err;
    }
  }
}
