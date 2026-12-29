import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { DomainError } from '@foodlog/domain';
import { z } from 'zod';
import type { LabelImage } from './ports.ts';

// Label and plate photos. Any Bedrock model that reads images in Converse fits; LABEL_MODEL and
// PLATE_MODEL switch it without a code change. Qwen3 VL runs inside AWS, costs half of Haiku 4.5
// and read more of our Ukrainian test labels correctly.
export const DEFAULT_PHOTO_MODEL = 'qwen.qwen3-vl-235b-a22b';

// API Gateway drops the request at 30 s; a photo takes 2 to 8.
const MODEL_TIMEOUT_MS = 25_000;

export type ConverseSender = Pick<BedrockRuntimeClient, 'send'>;
export const bedrock = (): ConverseSender => new BedrockRuntimeClient({ maxAttempts: 2 });

export type PhotoQuestion<T> = {
  model: string;
  image: LabelImage;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  /** Names the reader in logs and errors, e.g. "label reader". */
  reader: string;
};

const FORMATS = { 'image/jpeg': 'jpeg', 'image/webp': 'webp' } as const;

/** Reads the JSON object out of an answer, also from inside a code fence. Null when there is none. */
export function parseAnswer<T>(schema: z.ZodType<T>, text: string): T | null {
  try {
    const parsed = schema.safeParse(
      JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Asks a model about one photo and returns the answer in the given shape. */
export async function askAboutPhoto<T>(client: ConverseSender, q: PhotoQuestion<T>): Promise<T> {
  // Qwen has no schema-bound output on Bedrock, so the shape is asked for in words and checked here.
  const shape = JSON.stringify({ ...z.toJSONSchema(q.schema), $schema: undefined });
  let text: string;
  let stop: string | undefined;
  try {
    const res = await client.send(
      new ConverseCommand({
        modelId: q.model,
        system: [
          {
            text: `${q.system}\nAnswer with one JSON object and nothing else: no markdown, no comments. It must match this JSON Schema:\n${shape}`,
          },
        ],
        messages: [
          {
            role: 'user',
            content: [
              {
                image: {
                  format: FORMATS[q.image.mediaType],
                  source: { bytes: Buffer.from(q.image.data, 'base64') },
                },
              },
              { text: q.prompt },
            ],
          },
        ],
        inferenceConfig: { maxTokens: 4096, temperature: 0.2 },
      }),
      { abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS) },
    );
    text = (res.output?.message?.content ?? []).map((b) => b.text ?? '').join('');
    stop = res.stopReason;
  } catch (err) {
    console.error(`${q.reader} failed`, err);
    throw new DomainError('UPSTREAM_UNAVAILABLE', `${q.reader} unavailable`);
  }
  const answer = parseAnswer(q.schema, text);
  if (!answer)
    throw new DomainError('SCAN_UNREADABLE', `no ${q.reader} output (${stop ?? 'none'})`);
  return answer;
}
