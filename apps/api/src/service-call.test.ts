import { describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { MemoryRepository } from './memory-repo.ts';
import { allowed, runServiceCall, type ServiceCall } from './service-call.ts';
import type { FoodFacts } from './ports.ts';

const BUCKWHEAT = {
  barcode: '4820000000000',
  name: 'Гречка',
  per100g: { kcal: 340, protein: 12.6, fat: 3.3, carbs: 62 },
};
const off: FoodFacts = { search: async () => [BUCKWHEAT], byBarcode: async () => BUCKWHEAT };

function setup() {
  const app = createApp({
    repo: new MemoryRepository(),
    off,
    clock: () => new Date('2026-11-30T09:00:00Z'),
    labels: {
      read: async () => {
        throw new Error('no');
      },
    },
    plates: {
      read: async () => {
        throw new Error('no');
      },
    },
    scanLimits: { perUser: 1, global: 1 },
    paymentsEnabled: false,
  } as unknown as Parameters<typeof createApp>[0]);
  const call = (method: string, path: string, body?: unknown, extra: Partial<ServiceCall> = {}) =>
    runServiceCall(app, {
      kind: 'onlytools.service-call',
      v: 1,
      caller: 'assistant',
      sub: 'u-1',
      groups: ['foodlog-user'],
      method,
      path,
      ...(body === undefined ? {} : { body }),
      ...extra,
    });
  return { call };
}

describe('service calls', () => {
  it('logs a meal and reads the day as the named person', async () => {
    const { call } = setup();
    const search = await call('GET', '/search', undefined, { query: { q: 'гречка' } });
    expect(search.status).toBe(200);
    const item = (search.body as { items: { id: string; type: string }[] }).items[0];
    if (!item) throw new Error('no item');
    const add = await call('POST', '/diary/2026-11-30/entries', {
      meal: 'lunch',
      item: { type: item.type, id: item.id },
      grams: 200,
    });
    expect(add.status).toBe(201);
    const day = await call('GET', '/diary/2026-11-30');
    expect((day.body as { totals: { kcal: number } }).totals.kcal).toBe(680);
  });

  it('needs the FoodLog role and never grants admin', async () => {
    const { call } = setup();
    expect(
      (
        await call('GET', '/stats', undefined, {
          groups: [],
          query: { from: '2026-11-01', to: '2026-11-30' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await call('GET', '/admin/queue', undefined, { groups: ['foodlog-admin'] })).status,
    ).toBe(403);
  });

  it('refuses routes outside the list and public products', () => {
    const base: ServiceCall = {
      kind: 'onlytools.service-call',
      v: 1,
      caller: 'assistant',
      sub: 'u',
      groups: [],
      method: 'DELETE',
      path: '/me',
    };
    expect(allowed(base)).toBe(false);
    expect(allowed({ ...base, method: 'POST', path: '/products', body: { publish: true } })).toBe(
      false,
    );
    expect(allowed({ ...base, method: 'POST', path: '/products', body: { publish: false } })).toBe(
      true,
    );
    expect(allowed({ ...base, sub: '', method: 'GET', path: '/stats' })).toBe(false);
  });
});
