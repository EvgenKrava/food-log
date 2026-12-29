import { describe, expect, it } from 'vitest';
import { PushSubscriptionSchema } from './push.ts';

const ok = {
  endpoint: 'https://web.push.apple.com/abc',
  keys: { p256dh: 'k', auth: 'a' },
  locale: 'ru',
  timeZone: 'Europe/Kyiv',
};

describe('PushSubscriptionSchema', () => {
  it('accepts a browser subscription', () => {
    expect(PushSubscriptionSchema.parse(ok)).toEqual(ok);
  });
  it.each([
    ['plain http', { endpoint: 'http://push.example/abc' }],
    ['not a URL', { endpoint: 'abc' }],
    ['unknown time zone', { timeZone: 'Mars/Base' }],
    ['unknown language', { locale: 'de' }],
  ])('rejects %s', (_name, change) => {
    expect(PushSubscriptionSchema.safeParse({ ...ok, ...change }).success).toBe(false);
  });
});
