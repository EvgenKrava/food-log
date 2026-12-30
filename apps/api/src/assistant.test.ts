import { describe, expect, it, vi } from 'vitest';
import { MemoryRunStore, createAiRuns, type AiJob } from '@onlytools/ai-chat/server';
import { announceAnswer } from './answer-push.ts';
import { createFoodLog } from './app.ts';
import { TOOLS, claimsChange, languageOf, onlyRemoves, wrongLanguage } from './assistant.ts';
import type { BedrockRuntimeClient, ContentBlock } from '@aws-sdk/client-bedrock-runtime';
import { BedrockChatModel, fromBedrock } from './chat-model.ts';
import { MemoryRepository } from './memory-repo.ts';
import type { ChatBlock, ChatModel, ChatRequest } from './ports.ts';

const UID = '11111111-1111-1111-1111-111111111111';
const NOW = '2026-12-29T11:30:00Z';

/** Plays a script: each step sees the request and answers it. */
class FakeModel implements ChatModel {
  readonly seen: ChatRequest[] = [];
  script: ((r: ChatRequest) => ChatBlock[])[] = [];
  async reply(r: ChatRequest) {
    this.seen.push({ ...r, messages: structuredClone(r.messages) });
    const step = this.script.shift();
    if (!step) throw new Error('model is down');
    const blocks = step(r);
    for (const b of blocks) if (b.type === 'text') r.onText?.(b.text);
    return blocks;
  }
}
const say = (text: string) => (): ChatBlock[] => [{ type: 'text', text }];
const use = (name: string, input: unknown, id = 't1') => (): ChatBlock[] => [{ type: 'call', id, name, input }];
const lastResult = (r: ChatRequest) => {
  const b = r.messages.at(-1)?.content[0];
  return b?.type === 'result' ? b : undefined;
};

const RICE = { name: 'Рис пропарений варений', grams: 200, kcal: 130, protein: 2.7, fat: 0.3, carbs: 28 };
const FILLET = { name: 'Філе з овочами', grams: '200', kcal: '110', protein: 17, fat: 2, carbs: 4, food: null };

function setup() {
  const repo = new MemoryRepository();
  const model = new FakeModel();
  let asked = 0;
  const jobs: AiJob[] = [];
  const runs = createAiRuns({ store: new MemoryRunStore(), dispatch: async (job) => void jobs.push(job), flushMs: 1 });
  const { app, answer } = createFoodLog({
    runs,
    repo,
    off: { search: async () => [], byBarcode: async () => null },
    // Messages are ordered by time, so every question comes a moment later.
    clock: () => new Date(Date.parse(NOW) + asked * 10),
    identify: () => ({ sub: UID, email: 'a@x.io', groups: ['foodlog-user'] }),
    paymentsEnabled: false,
    assistant: model,
  });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const post = (text: string, requestId?: string) => {
    asked += 1;
    return call('POST', '/assistant/messages', { text, date: '2026-12-29', time: '13:30', language: 'uk', ...(requestId ? { requestId } : {}) });
  };
  const work = () => answer(jobs.at(-1) as AiJob);
  const run = async () => (await call('GET', '/assistant/run')).body.run;
  /** Asks and waits for the background answer; the body is the two newest messages of the chat. */
  const ask = async (text: string) => {
    const res = await post(text);
    if (res.status !== 202) return res;
    await work();
    const { messages } = (await call('GET', '/assistant/messages')).body;
    return { status: res.status, body: { messages: messages.slice(-2) } };
  };
  return { repo, model, call, ask, post, work, run, jobs };
}

describe('assistant', () => {
  it('records eaten food in the meal of that hour and tells what it saved', async () => {
    const { model, ask, call } = setup();
    model.script = [use('log_food', { items: [RICE, FILLET], date: null }), say('Записав **рис** і філе.')];
    const res = await ask('я щойно поїв 200 грам рису і 200 грам філе з овочами');
    expect(res.status).toBe(202);
    expect(res.body.messages[1]).toMatchObject({
      role: 'assistant',
      text: 'Записав рис і філе.',
      actions: [
        { kind: 'food_added', meal: 'lunch', name: RICE.name, grams: 200 },
        { kind: 'food_added', meal: 'lunch', name: FILLET.name, grams: 200 },
      ],
    });
    const day = (await call('GET', '/diary/2026-12-29')).body;
    expect(day.entries).toHaveLength(2);
    expect(day.totals.kcal).toBeCloseTo(480);
    expect(lastResult(model.seen[1] as ChatRequest)?.text).toContain('480 kcal');
    expect((await call('GET', '/assistant/messages')).body.messages).toHaveLength(2);
  });

  it('uses a known food by its code with the values the person has', async () => {
    const { model, ask, call } = setup();
    model.script = [use('log_food', { items: [RICE] }), say('ok')];
    await ask('рис');
    model.script = [use('log_food', { meal: 'dinner', items: [{ food: 'F1', grams: 152 }] }), say('ok')];
    await ask('ще 152 г рису на вечерю');
    const entries = (await call('GET', '/diary/2026-12-29')).body.entries;
    expect(entries[1]).toMatchObject({ meal: 'dinner', grams: 152, item: entries[0].item });
  });

  it('keeps the person’s own values for a food of the same name', async () => {
    const { model, ask, call } = setup();
    await call('POST', '/products', { name: 'Сирники', per100g: { kcal: 200, protein: 15, fat: 8, carbs: 17 }, publish: false });
    model.script = [use('log_food', { items: [{ name: 'сирники', grams: 100, kcal: 300, protein: 10, fat: 15, carbs: 30 }] }), say('ok')];
    await ask('100 г сирників');
    expect((await call('GET', '/diary/2026-12-29')).body.totals.kcal).toBe(200);
  });

  it('writes nothing when one item is incomplete, and lets the model fix it', async () => {
    const { model, ask, call } = setup();
    model.script = [
      use('log_food', { items: [RICE, { name: 'Філе', grams: 200 }] }),
      (r) => {
        expect(lastResult(r)).toMatchObject({ isError: true });
        return use('log_food', { items: [RICE, FILLET] })();
      },
      say('ok'),
    ];
    await ask('рис і філе');
    expect((await call('GET', '/diary/2026-12-29')).body.entries).toHaveLength(2);
  });

  it('does not record the same call twice in one turn', async () => {
    const { model, ask, call } = setup();
    model.script = [use('log_food', { items: [RICE] }), use('log_food', { items: [RICE] }), say('ok')];
    await ask('рис');
    expect((await call('GET', '/diary/2026-12-29')).body.entries).toHaveLength(1);
  });

  it('corrects and removes entries by code', async () => {
    const { model, ask, call } = setup();
    model.script = [use('log_food', { items: [RICE] }), say('ok')];
    await ask('рис');
    model.script = [use('change_entry', { entry: 'e1', grams: 150 }), say('ok')];
    expect((await ask('там було 150')).body.messages[1].actions).toMatchObject([{ kind: 'food_changed', grams: 150 }]);
    expect((await call('GET', '/diary/2026-12-29')).body.entries[0].grams).toBe(150);
    model.script = [use('remove_entry', { entry: 'e1' }), say('ok')];
    await ask('видали рис');
    expect((await call('GET', '/diary/2026-12-29')).body.entries).toEqual([]);
  });

  it('refuses a misread date', async () => {
    const { model, ask, repo } = setup();
    model.script = [use('log_food', { date: '2024-12-29', items: [RICE] }), say('Який це день?')];
    expect((await ask('рис')).body.messages[1].actions).toEqual([]);
    expect(repo.entries.size).toBe(0);
  });

  it('saves weight and hands the model the change', async () => {
    const { model, ask, call } = setup();
    await call('PUT', '/weight/2026-12-20', { kg: 83.6 });
    model.script = [use('save_weight', { kg: 82.4 }), say('Мінус 1,2 кг, круто!')];
    const res = await ask('моя вага 82,4');
    expect(res.body.messages[1].actions).toEqual([{ kind: 'weight_saved', date: '2026-12-29', kg: 82.4 }]);
    expect(lastResult(model.seen[1] as ChatRequest)?.text).toContain('-1.2 kg since 2026-12-20');
  });

  it('replays past recordings as tool calls, with alternating roles', async () => {
    const { model, ask } = setup();
    model.script = [use('log_food', { items: [RICE] }), say('Записав.')];
    await ask('рис');
    model.script = [say('Ще 1500 ккал.')];
    await ask('скільки лишилось?');
    const { messages } = model.seen[2] as ChatRequest;
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
    expect(messages[1]?.content[0]).toMatchObject({ type: 'call', name: 'log_food' });
    expect(messages.at(-1)?.content).toEqual([{ type: 'text', text: 'скільки лишилось?\n\n(Reply in Ukrainian.)' }]);
  });

  it('names the language of the message, and keeps the note out of the saved chat', async () => {
    const { model, ask, call } = setup();
    model.script = [say('Творог, 200 г.')];
    await ask('что мне съесть на ужин?');
    expect(model.seen[0]?.messages.at(-1)?.content).toEqual([
      { type: 'text', text: 'что мне съесть на ужин?\n\n(Reply in Russian.)' },
    ]);
    expect((await call('GET', '/assistant/messages')).body.messages[0].text).toBe('что мне съесть на ужин?');
  });

  it('reminds the model when it only claims to have recorded food', async () => {
    const { model, ask, call } = setup();
    model.script = [say('Записав! Залишилось 1 099 ккал.'), use('log_food', { items: [RICE] }), say('Записав рис.')];
    const res = await ask('я щойно поїв 200 г рису');
    expect(res.body.messages[1]).toMatchObject({ text: 'Записав рис.', actions: [{ kind: 'food_added' }] });
    expect((await call('GET', '/diary/2026-12-29')).body.entries).toHaveLength(1);
  });

  it('says honestly that nothing was saved when the model keeps claiming it', async () => {
    const { model, ask } = setup();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    model.script = [say('Записав!'), say('Записав!'), say('Готово, додано.')];
    const [, reply] = (await ask('я щойно поїв 200 г рису')).body.messages;
    expect(reply.text).toMatch(/^Не вдалося це записати/);
    expect(reply.actions).toEqual([]);
  });

  it('does not record food when asked only to remove it', async () => {
    const { model, ask, call } = setup();
    model.script = [use('log_food', { items: [RICE] }), say('ok')];
    await ask('рис');
    model.script = [use('log_food', { items: [RICE] }), use('remove_entry', { entry: 'e1' }), say('Видалив рис.')];
    expect((await ask('видали рис')).body.messages[1].actions).toMatchObject([{ kind: 'food_removed' }]);
    expect((await call('GET', '/diary/2026-12-29')).body.entries).toEqual([]);
  });

  it('translates an answer that came in the wrong language', async () => {
    const { model, ask } = setup();
    model.script = [say('На вечерю, щоб добрати білок, їж сир і рибу.'), say('На ужин ешь творог и рыбу.')];
    expect((await ask('что мне съесть на ужин?')).body.messages[1].text).toBe('На ужин ешь творог и рыбу.');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    model.script = [say('На вечерю, щоб добрати білок, їж сир і рибу.')];
    expect((await ask('что мне съесть на ужин?')).body.messages[1].text).toContain('На вечерю');
  });

  it('still tells about saved food when the model fails afterwards', async () => {
    const { model, ask } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    model.script = [use('log_food', { items: [RICE] })];
    const res = await ask('рис');
    expect(res.status).toBe(202);
    expect(res.body.messages[1]).toMatchObject({ text: 'Готово, записано.', actions: [{ kind: 'food_added' }] });
  });

  it('keeps the question when the model is down, and answers it on a retry', async () => {
    const { model, ask, call, run, work } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await ask('привіт');
    expect(await run()).toMatchObject({ status: 'failed', canRetry: true });
    model.script = [say('Привіт!')];
    expect((await call('POST', '/assistant/run/retry')).status).toBe(202);
    await work();
    const { messages } = (await call('GET', '/assistant/messages')).body;
    expect(messages.map((m: { text: string }) => m.text)).toEqual(['привіт', 'Привіт!']);
    expect((model.seen.at(-1) as ChatRequest).messages).toHaveLength(1);
    expect((await call('POST', '/assistant/run/retry')).status).toBe(409);
  });

  it('answers in the background, one question at a time, and a repeated request once', async () => {
    const { model, call, post, work, run, jobs } = setup();
    model.script = [say('Привіт!')];
    const first = await post('привіт', 'request-1');
    expect(first).toMatchObject({ status: 202, body: { messages: [{ text: 'привіт' }], run: { status: 'queued' } } });
    expect((await post('привіт', 'request-1')).body.run.id).toBe(first.body.run.id);
    expect((await post('ще', 'request-2')).status).toBe(409);
    expect((await call('DELETE', '/assistant/messages')).status).toBe(409);
    expect(jobs).toHaveLength(1);
    expect((await call('GET', '/assistant/messages')).body.messages).toHaveLength(1);
    await work();
    expect(await run()).toMatchObject({ status: 'done', text: 'Привіт!' });
    expect((await call('GET', '/assistant/messages')).body.messages).toHaveLength(2);
  });

  it('never shows a claim live before something is really recorded', async () => {
    const { model, post, work, run } = setup();
    const shown: string[] = [];
    const look = (blocks: ChatBlock[]) => async (r: ChatRequest) => {
      for (const b of blocks) if (b.type === 'text') r.onText?.(b.text);
      await new Promise((done) => setTimeout(done, 20));
      shown.push((await run()).text);
      return blocks;
    };
    const steps = [look([{ type: 'text', text: 'Записав рис!' }]), look(use('log_food', { items: [RICE] })()), look([{ type: 'text', text: 'Записав рис.' }])];
    model.reply = async (r) => (steps.shift() as (typeof steps)[number])(r);
    await post('рис');
    await work();
    expect(shown).toEqual(['', '', 'Записав рис.']);
    expect(await run()).toMatchObject({ text: 'Записав рис.', items: [{ kind: 'food_added', name: RICE.name }] });
  });

  it('keeps what was said and done when the person stops the answer', async () => {
    const { model, call, post, work } = setup();
    const steps = [
      async () => use('log_food', { items: [RICE] })(),
      async (r: ChatRequest) => {
        r.onText?.('Рис записано, а ще');
        await call('POST', '/assistant/run/stop');
        return new Promise<ChatBlock[]>((_, reject) => r.signal.addEventListener('abort', () => reject(new Error('aborted'))));
      },
    ];
    model.reply = (r) => (steps.shift() as (typeof steps)[number])(r);
    await post('рис');
    await work();
    const { messages } = (await call('GET', '/assistant/messages')).body;
    expect(messages[1]).toMatchObject({ text: 'Рис записано, а ще', actions: [{ kind: 'food_added' }] });
  });

  it('pushes a waiting answer to the person’s own devices only', async () => {
    const { repo } = setup();
    const device = (uid: string) => ({
      uid, endpoint: `https://push.test/${uid}`, keys: { p256dh: 'a', auth: 'b' }, timeZone: 'Europe/Kyiv', locale: 'uk' as const, updatedAt: NOW,
    });
    await repo.putPushDevice(device(UID), 9e9);
    await repo.putPushDevice(device('other'), 9e9);
    const send = vi.fn(async () => 'gone' as const);
    await announceAnswer({ repo, sender: { send }, now: new Date(NOW) }, { owner: UID, text: `Рис\n${'о'.repeat(200)}` });
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ uid: UID }),
      { title: 'Помічник відповів', body: expect.stringMatching(/^Рис о+…$/), url: '/chat' },
    );
    expect(await repo.listPushDevices(0)).toHaveLength(1);
  });

  it('limits messages per day apart from photo scans', async () => {
    const { ask, repo } = setup();
    repo.scanCounts.set(`chat#2026-12-29#${UID}`, 100);
    expect((await ask('привіт')).status).toBe(429);
  });

  it('clears the chat, also together with all data', async () => {
    const { model, ask, call, repo } = setup();
    model.script = [say('Привіт!'), say('Привіт!')];
    await ask('привіт');
    expect((await call('DELETE', '/assistant/messages')).status).toBe(204);
    expect(repo.chat.size).toBe(0);
    await ask('привіт');
    await call('DELETE', '/me');
    expect(repo.chat.size).toBe(0);
  });
});

describe('weight note', () => {
  const PROFILE = {
    sex: 'male', birthYear: 1990, heightCm: 180, activity: 'light', goal: 'lose', locale: 'uk',
    targetsManual: false, goalWeightKg: 78,
  };
  async function weighed(from: number, to: number, language = 'uk') {
    const s = setup();
    await s.call('PUT', '/weight/2026-12-01', { kg: from + 1 });
    await s.call('PUT', '/weight/2026-12-20', { kg: from });
    await s.call('PUT', '/weight/2026-12-29', { kg: to });
    await s.call('PUT', '/profile', PROFILE);
    s.model.script = [say('Додай білка на сніданок.')];
    const res = await s.call('POST', '/assistant/weight', { date: '2026-12-29', language });
    return { ...s, text: res.body.messages[0].text as string };
  }

  it('is glad about progress with exact numbers, then gives advice', async () => {
    const { text, call } = await weighed(83.6, 82.4);
    expect(text).toBe('О, круто! −1,2 кг з 20 грудня. Усього з 1 грудня: −2,2 кг. До цілі ще 4,4 кг.\n\nДодай білка на сніданок.');
    expect((await call('GET', '/assistant/messages')).body.messages).toHaveLength(1);
  });

  it('stays calm about a gain, in the chosen language', async () => {
    expect((await weighed(82, 82.5, 'ru')).text).toMatch(/^\+0,5 кг с 20 декабря\. Один замер/);
  });

  it('does not cheer below the healthy weight', async () => {
    const { text } = await weighed(59, 58);
    expect(text).not.toContain('круто');
    expect(text).toContain('лікарем');
  });

  it('works without the model and needs a saved weight', async () => {
    const { call } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await call('POST', '/assistant/weight', { date: '2026-12-29' })).status).toBe(404);
    await call('PUT', '/weight/2026-12-29', { kg: 80 });
    const res = await call('POST', '/assistant/weight', { date: '2026-12-29' });
    expect(res.body.messages[0].text).toBe('80 кг записано. Це перша точка, від неї й рахуватимемо.');
  });
});

describe('claimsChange', () => {
  it.each([
    ['Записав! Ти сьогодні з’їв рис.', 'поїв рису', true],
    ['Готово, додано на обід.', 'поїв рису', true],
    ['Записал на обед.', 'поел риса', true],
    ['Done, I logged it.', 'I ate rice', true],
    ['Сьогодні записано 480 ккал.', 'що записано сьогодні?', false],
    ['Ти вже записав два яйця.', 'поїв яйця', false],
    ['Я ще нічого не записав.', 'поїв', false],
    ['Скільки грамів рису було?', 'поїв рису', false],
  ])('%s: %s', (reply, message, claims) => expect(claimsChange(reply, message)).toBe(claims));
});

describe('wrongLanguage', () => {
  it('tolerates a food name but not a whole answer', () => {
    expect(wrongLanguage('Осталось немного: «філе з овочами».', 'ru')).toBe(false);
    expect(wrongLanguage('На вечерю, щоб добрати білок, їж сир і рибу.', 'ru')).toBe(true);
    expect(wrongLanguage('На вечерю їж сир.', 'uk')).toBe(false);
    expect(wrongLanguage('Ты уже съел рыбу, это хорошо.', 'uk')).toBe(true);
    expect(wrongLanguage('Eat fish.', 'en')).toBe(false);
  });
});

describe('onlyRemoves', () => {
  it.each([
    ['видали каву', true],
    ['Прибери, будь ласка, рис з обіду', true],
    ['удали кофе', true],
    ['remove the coffee', true],
    ['видали каву, я пив чай', false],
    ['убери рис и запиши гречку', false],
    ['видали рис, додай гречку', false],
    ['remove the coffee, I had tea', false],
    ['я з’їв рис', false],
    ['поїв рису', false],
  ])('%s: %s', (text, only) => expect(onlyRemoves(text)).toBe(only));
});

describe('languageOf', () => {
  it.each([
    ['я щойно поїв рису', 'uk'],
    ['что мне съесть на ужин?', 'ru'],
    ['сколько осталось', 'ru'],
    ['200 г рису', null],
    ['вага 82,4', null],
    ['what should I eat?', 'en'],
    ['ok', null],
    ['82,4', null],
  ])('%s: %s', (text, language) => expect(languageOf(text)).toBe(language));
});

describe('model adapter', () => {
  const LEAK: ContentBlock = { text: 'Записую.\n<｜DSML｜function_calls>\n<｜DSML｜invoke name="log_food">' };
  const CALL: ContentBlock = { toolUse: { toolUseId: 'a', name: 'log_food', input: {} } };
  const answering = (...answers: ContentBlock[][]) => {
    const send = vi.fn(async () => ({ output: { message: { content: answers.shift() } } }));
    const model = new BedrockChatModel('m', { send } as unknown as BedrockRuntimeClient);
    const reply = () => model.reply({ system: '', messages: [], tools: TOOLS, maxTokens: 10, signal: AbortSignal.timeout(1000) });
    return { send, reply };
  };

  it('cuts tool markup leaked into the text', async () => {
    const { send, reply } = answering([LEAK, CALL]);
    expect(await reply()).toEqual([{ type: 'text', text: 'Записую.' }, { type: 'call', id: 'a', name: 'log_food', input: {} }]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('asks again when the call leaked into the text only, and gives up after that', async () => {
    const good = answering([LEAK], [CALL]);
    expect(await good.reply()).toHaveLength(1);
    await expect(answering([LEAK], [LEAK]).reply()).rejects.toThrow('as text');
  });

  it('drops reasoning and keeps text and calls', () => {
    expect(
      fromBedrock([
        { reasoningContent: { reasoningText: { text: 'hmm' } } },
        { text: '<think>secret</think>Привіт' },
        { toolUse: { toolUseId: 'a', name: 'search_food', input: { query: 'x' } } },
      ]),
    ).toEqual([
      { type: 'text', text: 'Привіт' },
      { type: 'call', id: 'a', name: 'search_food', input: { query: 'x' } },
    ]);
  });

  it('describes every tool with a plain object schema', () => {
    for (const t of TOOLS) expect(t.schema).toMatchObject({ type: 'object' });
    expect(JSON.stringify(TOOLS)).not.toContain('$schema');
  });
});
