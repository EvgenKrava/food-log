import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GoogleHealth, parseGoogleHealthKeys, rollupDays, seal, unseal } from './google-health.ts';
import { HealthAccessLost } from './ports.ts';

const vaultKey = randomBytes(32).toString('base64url');
const keys = async () => ({ clientId: 'id', clientSecret: 'secret', vaultKey });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('sealed tokens', () => {
  it('come back as they went in and differ each time', () => {
    const a = seal('1//refresh', vaultKey);
    expect(a).not.toContain('refresh');
    expect(seal('1//refresh', vaultKey)).not.toBe(a);
    expect(unseal(a, vaultKey)).toBe('1//refresh');
  });

  it('do not open with another key or after tampering', () => {
    const a = seal('1//refresh', vaultKey);
    expect(() => unseal(a, randomBytes(32).toString('base64url'))).toThrow();
    expect(() => unseal(`${a.slice(0, -2)}AA`, vaultKey)).toThrow();
  });
});

describe('keys', () => {
  it('need a client and a 32-byte vault key', () => {
    expect(
      parseGoogleHealthKeys(JSON.stringify({ clientId: 'a', clientSecret: 'b', vaultKey }))
        .clientId,
    ).toBe('a');
    expect(() =>
      parseGoogleHealthKeys(
        JSON.stringify({ clientId: 'a', clientSecret: 'b', vaultKey: 'short' }),
      ),
    ).toThrow();
    expect(() => parseGoogleHealthKeys(undefined)).toThrow();
  });
});

describe('daily roll-up', () => {
  it('reads whole kilocalories per calendar day and skips days without a number', () => {
    expect(
      rollupDays({
        rollupDataPoints: [
          {
            civilStartTime: { date: { year: 2026, month: 12, day: 9 } },
            activeEnergyBurned: { kcalSum: 881.6 },
          },
          { civilStartTime: { date: { year: 2026, month: 12, day: 10 } } },
          { activeEnergyBurned: { kcalSum: 5 } },
        ],
      }),
    ).toEqual([{ date: '2026-12-09', kcal: 882 }]);
    expect(rollupDays({})).toEqual([]);
  });
});

describe('GoogleHealth', () => {
  it('trades the code for a sealed refresh token', async () => {
    const calls: { url: string; body: string }[] = [];
    const http = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body) });
      return json({ access_token: 'a', refresh_token: '1//r' });
    }) as typeof fetch;
    const sealed = await new GoogleHealth(keys, http).connect(
      'code-1',
      'https://foodlog.onlytools.click/health',
    );
    expect(unseal(sealed, vaultKey)).toBe('1//r');
    expect(calls[0]?.body).toContain('code=code-1');
    expect(calls[0]?.body).toContain('client_secret=secret');
  });

  it('asks for the days with a fresh access token', async () => {
    const seen: { url: string; auth: string | null; body: string }[] = [];
    const http = (async (url: string | URL | Request, init?: RequestInit) => {
      seen.push({
        url: String(url),
        auth: new Headers(init?.headers).get('authorization'),
        body: String(init?.body),
      });
      return String(url).includes('oauth2')
        ? json({ access_token: 'acc' })
        : json({
            rollupDataPoints: [
              {
                civilStartTime: { date: { year: 2026, month: 12, day: 29 } },
                activeEnergyBurned: { kcalSum: 400 },
              },
            ],
          });
    }) as typeof fetch;
    const days = await new GoogleHealth(keys, http).daily(
      seal('1//r', vaultKey),
      '2026-12-23',
      '2026-12-30',
    );
    expect(days).toEqual([{ date: '2026-12-29', kcal: 400 }]);
    expect(seen[1]?.url).toContain(
      '/v4/users/me/dataTypes/active-energy-burned/dataPoints:dailyRollUp',
    );
    expect(seen[1]?.auth).toBe('Bearer acc');
    expect(JSON.parse(seen[1]?.body ?? '{}')).toEqual({
      range: {
        start: { date: { year: 2026, month: 12, day: 23 } },
        end: { date: { year: 2026, month: 12, day: 30 } },
      },
      windowSizeDays: 1,
    });
  });

  it('says the access is lost when Google refuses the token', async () => {
    const http = (async () => json({ error: 'invalid_grant' }, 400)) as typeof fetch;
    await expect(
      new GoogleHealth(keys, http).daily(seal('1//r', vaultKey), '2026-12-23', '2026-12-30'),
    ).rejects.toBeInstanceOf(HealthAccessLost);
  });
});
