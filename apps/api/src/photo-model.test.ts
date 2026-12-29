import type { ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { DomainError } from '@foodlog/domain';
import { describe, expect, it, vi } from 'vitest';
import { BedrockLabelReader } from './label-reader.ts';
import { DEFAULT_PHOTO_MODEL, type ConverseSender } from './photo-model.ts';
import { BedrockPlateReader } from './plate-reader.ts';

const image = { data: Buffer.from('jpg').toString('base64'), mediaType: 'image/jpeg' } as const;
const label = {
  readable: true,
  name: 'Сирники',
  brand: null,
  barcode: null,
  basis: 'per100g',
  servingSizeG: null,
  energyKcal: 210.75,
  energyKj: 883.25,
  protein: 15.93,
  fat: 8.43,
  carbs: 17.94,
};
const plate = {
  isFood: true,
  items: [{ name: 'Рис', grams: 200, kcal: 130, protein: 3, fat: 0, carbs: 28 }],
};

function fake(text: string | Error) {
  const send = vi.fn<(cmd: ConverseCommand) => Promise<unknown>>(async () => {
    if (text instanceof Error) throw text;
    return {
      stopReason: 'end_turn',
      output: { message: { role: 'assistant', content: [{ text }] } },
    };
  });
  return {
    client: { send } as unknown as ConverseSender,
    input: () => send.mock.calls[0]?.[0].input,
  };
}

describe('photo readers', () => {
  it('sends the photo and the wanted shape, and reads the label back without the nulls', async () => {
    const { client, input } = fake(JSON.stringify(label));
    const reading = await new BedrockLabelReader(undefined, client).read(image);
    expect(reading).toMatchObject({ name: 'Сирники', energyKcal: 210.75, carbs: 17.94 });
    expect(reading.brand).toBeUndefined();
    expect(input()?.modelId).toBe(DEFAULT_PHOTO_MODEL);
    expect(input()?.messages?.[0]?.content?.[0]?.image?.format).toBe('jpeg');
    expect(input()?.system?.[0]?.text).toContain('"energyKcal"');
  });

  it('asks for food names in the app language and passes the note on', async () => {
    const { client, input } = fake(`\`\`\`json\n${JSON.stringify(plate)}\n\`\`\``);
    const reading = await new BedrockPlateReader('m', client).read(image, {
      language: 'ru',
      note: 'без масла',
    });
    expect(reading.items).toHaveLength(1);
    const prompt = input()?.messages?.[0]?.content?.[1]?.text;
    expect(prompt).toContain('in Russian');
    expect(prompt).toContain('без масла');
  });

  it('calls an answer without the wanted shape unreadable', async () => {
    for (const text of ['', 'I cannot see a label.', '{"readable":true}'])
      await expect(
        new BedrockLabelReader('m', fake(text).client).read(image),
      ).rejects.toMatchObject({ code: 'SCAN_UNREADABLE' });
  });

  it('reports a failed call as unavailable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = new BedrockLabelReader('m', fake(new Error('throttled')).client).read(image);
    await expect(failed).rejects.toBeInstanceOf(DomainError);
    await expect(failed).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });
});
