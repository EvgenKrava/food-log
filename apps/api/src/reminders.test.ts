import { describe, expect, it, vi } from 'vitest';
import type { Meal, PushMessage } from '@foodlog/contracts';
import { createApp } from './app.ts';
import { MemoryRepository } from './memory-repo.ts';
import { parseVapidKeys } from './push-sender.ts';
import type { PushSender, StoredPushDevice } from './ports.ts';
import { runReminders } from './reminders.ts';

const NINE_IN_KYIV = new Date('2026-12-29T07:00:20Z');
const FAR = Math.floor(NINE_IN_KYIV.getTime() / 1000) + 30 * 86_400;

const device = (over: Partial<StoredPushDevice> = {}): StoredPushDevice => ({
  uid: 'alice',
  endpoint: 'https://push.example/alice',
  keys: { p256dh: 'k', auth: 'a' },
  locale: 'ru',
  timeZone: 'Europe/Kyiv',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...over,
});

class FakeSender implements PushSender {
  sent: { endpoint: string; message: PushMessage }[] = [];
  answer: (d: StoredPushDevice) => 'sent' | 'gone' = () => 'sent';
  async send(d: StoredPushDevice, message: PushMessage) {
    const result = this.answer(d);
    if (result === 'sent') this.sent.push({ endpoint: d.endpoint, message });
    return result;
  }
}

async function setup(...devices: StoredPushDevice[]) {
  const repo = new MemoryRepository();
  for (const d of devices) await repo.putPushDevice(d, FAR);
  const sender = new FakeSender();
  return { repo, sender, run: (now = NINE_IN_KYIV) => runReminders({ repo, sender, now }) };
}

describe('runReminders', () => {
  it('sends three reminders over a Kyiv day, each for its meal', async () => {
    const { sender, run } = await setup(device());
    for (let h = 0; h < 24; h++) await run(new Date(Date.UTC(2026, 11, 29, h, 0, 20)));
    expect(sender.sent.map((s) => s.message)).toEqual([
      { title: 'Уже поели?', body: 'Не забудьте записать завтрак.', url: '/add?meal=breakfast' },
      { title: 'Уже поели?', body: 'Не забудьте записать обед.', url: '/add?meal=lunch' },
      { title: 'Уже поели?', body: 'Не забудьте записать ужин.', url: '/add?meal=dinner' },
    ]);
  });

  it('stays quiet about a meal that is already logged today, and only about that one', async () => {
    const { repo, sender, run } = await setup(device());
    const per100g = { kcal: 100, protein: 1, fat: 1, carbs: 1 };
    const log = (id: string, date: string, meal: Meal) =>
      repo.putEntry(
        'alice',
        { id, date, meal, item: { type: 'product', id }, name: 'Борщ', per100g, grams: 100, nutrients: per100g, createdAt: `${date}T08:00:00.000Z` },
        undefined,
      );
    await log('1', '2026-12-29', 'lunch');
    await log('2', '2026-12-28', 'dinner'); // yesterday’s dinner does not count
    await log('3', '2026-12-29', 'snack');
    for (const hour of [7, 12, 17]) await run(new Date(Date.UTC(2026, 11, 29, hour)));
    expect(sender.sent.map((s) => s.message.url)).toEqual(['/add?meal=breakfast', '/add?meal=dinner']);
  });

  it('adds a weight reminder in the morning after three days without an entry, then after a week', async () => {
    const { repo, sender, run } = await setup(device());
    await repo.putWeight('alice', { date: '2026-12-26', kg: 80 }, undefined);
    for (let day = 27; day <= 41; day++) {
      for (const hour of [7, 12, 17]) await run(new Date(Date.UTC(2026, 11, day, hour)));
    }
    const weight = sender.sent.filter((s) => s.message.url === '/stats').map((s) => s.message.body);
    expect(weight).toEqual([
      'Вы не записывали вес уже 3 дня.',
      'Вы не записывали вес уже неделю или дольше.',
      'Вы не записывали вес уже неделю или дольше.',
    ]);
    expect(sender.sent).toHaveLength(15 * 3 + 3);
  });

  it('uses each device’s own clock', async () => {
    const { sender, run } = await setup(
      device(),
      device({ uid: 'bob', endpoint: 'https://push.example/bob', timeZone: 'America/New_York' }),
    );
    await run();
    expect(sender.sent.map((s) => s.endpoint)).toEqual(['https://push.example/alice']);
  });

  it('forgets a device the browser dropped, and one failure does not stop the others', async () => {
    const { repo, sender, run } = await setup(
      device({ uid: 'gone', endpoint: 'https://push.example/gone' }),
      device({ uid: 'broken', endpoint: 'https://push.example/broken' }),
      device(),
    );
    sender.answer = (d) => {
      if (d.uid === 'broken') throw new Error('push service is down');
      return d.uid === 'gone' ? 'gone' : 'sent';
    };
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await run()).toEqual({ sent: 1, gone: 1, failed: 1 });
    log.mockRestore();
    expect((await repo.listPushDevices(0)).map((d) => d.uid)).toEqual(['broken', 'alice']);
  });

  it('sends once to a browser that two accounts used, in the latest one’s language', async () => {
    const { sender, run } = await setup(
      device({ uid: 'new', locale: 'en', updatedAt: '2026-12-20T00:00:00.000Z' }),
      device({ uid: 'old' }),
    );
    await run();
    expect(sender.sent.map((s) => s.message.title)).toEqual(['Eaten yet?']);
  });
});

describe('/push', () => {
  const body = { endpoint: 'https://push.example/x', keys: { p256dh: 'k', auth: 'a' }, locale: 'uk', timeZone: 'Europe/Kyiv' };

  function api(configured = true) {
    const repo = new MemoryRepository();
    const app = createApp({
      repo,
      off: { search: async () => [], byBarcode: async () => null },
      clock: () => NINE_IN_KYIV,
      identify: () => ({ sub: 'alice', email: '', groups: ['foodlog-user'] }),
      ...(configured ? { pushKey: async () => 'PUBLIC' } : {}),
    });
    const call = (method: string, path: string, json?: unknown) =>
      app.request(`/api${path}`, { method, ...(json === undefined ? {} : { body: JSON.stringify(json) }) });
    const devices = () => repo.listPushDevices(Math.floor(NINE_IN_KYIV.getTime() / 1000));
    return { call, devices };
  }

  it('hands out the public key, or says push is unavailable', async () => {
    expect(await (await api().call('GET', '/push')).json()).toEqual({ publicKey: 'PUBLIC' });
    expect((await api(false).call('GET', '/push')).status).toBe(503);
  });

  it('turns reminders on (repeating it adds nothing) and off for the caller’s device', async () => {
    const { call, devices } = api();
    expect((await call('PUT', '/push', body)).status).toBe(204);
    await call('PUT', '/push', { ...body, locale: 'ru' });
    expect(await devices()).toEqual([{ ...body, locale: 'ru', uid: 'alice', updatedAt: NINE_IN_KYIV.toISOString() }]);
    expect((await call('DELETE', '/push', { endpoint: body.endpoint })).status).toBe(204);
    expect(await devices()).toEqual([]);
  });

  it('deleting my data turns reminders off', async () => {
    const { call, devices } = api();
    await call('PUT', '/push', body);
    await call('DELETE', '/me');
    expect(await devices()).toEqual([]);
  });

  it('rejects a bad subscription', async () => {
    expect((await api().call('PUT', '/push', { ...body, endpoint: 'http://10.0.0.1/' })).status).toBe(400);
  });
});

describe('parseVapidKeys', () => {
  it('needs both keys', () => {
    expect(parseVapidKeys('{"publicKey":"a","privateKey":"b"}')).toEqual({ publicKey: 'a', privateKey: 'b' });
    expect(() => parseVapidKeys('{"publicKey":"a"}')).toThrow('push keys are not configured');
  });
});
