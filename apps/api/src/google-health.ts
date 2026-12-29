import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { IsoDate } from '@foodlog/contracts';
import { HealthAccessLost, type HealthDay, type HealthSource } from './ports.ts';

/** What SSM `/foodlog/google-health` holds; written once by scripts/set-google-health.mjs. */
export type GoogleHealthKeys = { clientId: string; clientSecret: string; vaultKey: string };

export function parseGoogleHealthKeys(value: string | undefined): GoogleHealthKeys {
  const parsed: unknown = JSON.parse(value ?? 'null');
  const k = parsed as Partial<GoogleHealthKeys> | null;
  if (
    !k ||
    typeof k.clientId !== 'string' ||
    typeof k.clientSecret !== 'string' ||
    typeof k.vaultKey !== 'string'
  ) {
    throw new Error('Google Health keys are malformed');
  }
  if (Buffer.from(k.vaultKey, 'base64url').length !== 32)
    throw new Error('Google Health vault key must be 32 bytes');
  return { clientId: k.clientId, clientSecret: k.clientSecret, vaultKey: k.vaultKey };
}

export const GOOGLE_HEALTH_SCOPE =
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const ROLLUP_URL =
  'https://health.googleapis.com/v4/users/me/dataTypes/active-energy-burned/dataPoints:dailyRollUp';
const TIMEOUT_MS = 8000;

/** AES-256-GCM: iv.tag.ciphertext, each base64url. A refresh token never reaches the table in the clear. */
export function seal(text: string, vaultKey: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(vaultKey, 'base64url'), iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString('base64url')).join('.');
}

export function unseal(sealed: string, vaultKey: string): string {
  const [iv, tag, body] = sealed.split('.').map((p) => Buffer.from(p, 'base64url'));
  if (!iv || !tag || !body) throw new Error('sealed token is malformed');
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(vaultKey, 'base64url'), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}

const civil = (date: IsoDate) => {
  const [year, month, day] = date.split('-').map(Number);
  return { date: { year, month, day } };
};
const iso = (d: { year?: number; month?: number; day?: number } | undefined): IsoDate | null =>
  d?.year && d.month && d.day
    ? `${String(d.year).padStart(4, '0')}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`
    : null;

type Rollup = {
  rollupDataPoints?: {
    civilStartTime?: { date?: { year?: number; month?: number; day?: number } };
    activeEnergyBurned?: { kcalSum?: number };
  }[];
};

/** Turns Google's daily roll-up into whole kilocalories per calendar day; days without a number are left out. */
export function rollupDays(body: unknown): HealthDay[] {
  const days: HealthDay[] = [];
  for (const p of (body as Rollup | null)?.rollupDataPoints ?? []) {
    const date = iso(p.civilStartTime?.date);
    const kcal = p.activeEnergyBurned?.kcalSum;
    if (date && typeof kcal === 'number' && Number.isFinite(kcal) && kcal >= 0)
      days.push({ date, kcal: Math.round(kcal) });
  }
  return days;
}

/** Google Health over plain HTTPS: the phone's Google Health app uploads Apple Health or Health Connect data there. */
export class GoogleHealth implements HealthSource {
  private readonly keys: () => Promise<GoogleHealthKeys>;
  private readonly http: typeof fetch;

  constructor(keys: () => Promise<GoogleHealthKeys>, http: typeof fetch = fetch) {
    this.keys = keys;
    this.http = http;
  }

  async clientId() {
    return (await this.keys()).clientId;
  }

  private async token(
    params: Record<string, string>,
  ): Promise<{ access_token?: string; refresh_token?: string }> {
    const { clientId, clientSecret } = await this.keys();
    const res = await this.http(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...params, client_id: clientId, client_secret: clientSecret }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => null)) as {
      error?: string;
      access_token?: string;
      refresh_token?: string;
    } | null;
    // invalid_grant: the code was used or the person took the access back (or Google's weekly test-mode expiry).
    if (body?.error === 'invalid_grant') throw new HealthAccessLost();
    if (!res.ok || !body)
      throw new Error(`Google token endpoint answered ${res.status} ${body?.error ?? ''}`);
    return body;
  }

  async connect(code: string, redirectUri: string) {
    const body = await this.token({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    });
    // No refresh token means Google would cut us off within the hour.
    if (!body.refresh_token) throw new HealthAccessLost();
    return seal(body.refresh_token, (await this.keys()).vaultKey);
  }

  async daily(sealed: string, from: IsoDate, toExclusive: IsoDate) {
    const refresh = unseal(sealed, (await this.keys()).vaultKey);
    const { access_token: access } = await this.token({
      grant_type: 'refresh_token',
      refresh_token: refresh,
    });
    if (!access) throw new Error('Google gave no access token');
    const res = await this.http(ROLLUP_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        range: { start: civil(from), end: civil(toExclusive) },
        windowSizeDays: 1,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 401 || res.status === 403) throw new HealthAccessLost();
    if (!res.ok) throw new Error(`Google Health answered ${res.status}`);
    return rollupDays(await res.json());
  }

  async disconnect(sealed: string) {
    const refresh = unseal(sealed, (await this.keys()).vaultKey);
    await this.http(REVOKE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: refresh }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }
}
