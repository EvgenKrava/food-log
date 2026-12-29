import { GetParameterCommand, ParameterNotFound, SSMClient } from '@aws-sdk/client-ssm';
import { handle } from 'hono/aws-lambda';
import { createApp } from './app.ts';
import { BedrockChatModel } from './chat-model.ts';
import { DynamoRepository } from './dynamo-repo.ts';
import { GoogleHealth, parseGoogleHealthKeys, type GoogleHealthKeys } from './google-health.ts';
import { BedrockLabelReader } from './label-reader.ts';
import { BedrockPlateReader } from './plate-reader.ts';
import { HttpFoodFacts } from './off.ts';
import { cachedPlanLimits } from './plans.ts';
import { parseVapidKeys, WebPushSender, type VapidKeys } from './push-sender.ts';
import { runReminders } from './reminders.ts';
import { S3PhotoStore } from './s3-photos.ts';

const table = process.env.TABLE_NAME;
if (!table) throw new Error('TABLE_NAME is not set');

const photoBucket = process.env.PHOTO_BUCKET;
const publicUrl = process.env.PUBLIC_URL;

const ssm = new SSMClient({});
const limitsParam = process.env.PLAN_LIMITS_PARAM ?? '/onlytools/plans/limits';
const planLimits = cachedPlanLimits(async () => {
  try {
    const res = await ssm.send(new GetParameterCommand({ Name: limitsParam }));
    return res.Parameter?.Value;
  } catch (err) {
    if (err instanceof ParameterNotFound) return undefined;
    throw err;
  }
});

const pushKeysParam = process.env.PUSH_KEYS_PARAM;
let pushKeysLoaded: Promise<VapidKeys> | undefined;
/** Read once per container; a failed read is tried again next time. */
const pushKeys = () =>
  (pushKeysLoaded ??= ssm
    .send(new GetParameterCommand({ Name: pushKeysParam, WithDecryption: true }))
    .then((res) => parseVapidKeys(res.Parameter?.Value))
    .catch((err: unknown) => {
      pushKeysLoaded = undefined;
      throw err;
    }));

const healthParam = process.env.GOOGLE_HEALTH_PARAM;
let healthKeysLoaded: Promise<GoogleHealthKeys> | undefined;
/** Read once per container; a failed read (the key is not there yet) is tried again next time. */
const healthKeys = () =>
  (healthKeysLoaded ??= ssm
    .send(new GetParameterCommand({ Name: healthParam, WithDecryption: true }))
    .then((res) => parseGoogleHealthKeys(res.Parameter?.Value))
    .catch((err: unknown) => {
      healthKeysLoaded = undefined;
      throw err;
    }));

const repo = new DynamoRepository(table);

const app = createApp({
  repo,
  ...(pushKeysParam ? { pushKey: async () => (await pushKeys()).publicKey } : {}),
  ...(healthParam ? { health: new GoogleHealth(healthKeys) } : {}),
  ...(publicUrl ? { publicUrl } : {}),
  off: new HttpFoodFacts(),
  clock: () => new Date(),
  planLimits,
  paymentsEnabled: process.env.PAYMENTS_ENABLED === 'true',
  ...(photoBucket && publicUrl ? { photos: new S3PhotoStore(photoBucket, publicUrl) } : {}),
  labels: new BedrockLabelReader(process.env.LABEL_MODEL || undefined),
  plates: new BedrockPlateReader(process.env.PLATE_MODEL || process.env.LABEL_MODEL || undefined),
  assistant: new BedrockChatModel(process.env.ASSISTANT_MODEL || undefined),
  scanLimits: {
    perUser: 3,
    global: Number(process.env.SCAN_LIMIT_GLOBAL ?? 300),
  },
});

const http = handle(app);

/** API Gateway requests, plus the hourly EventBridge event that sends meal reminders. */
export const handler = (
  event: Parameters<typeof http>[0] | { job: 'reminders' },
  context: Parameters<typeof http>[1],
) =>
  'job' in event
    ? runReminders({
        repo,
        sender: new WebPushSender(pushKeys, publicUrl ?? 'https://foodlog.onlytools.click'),
        now: new Date(),
      })
    : http(event, context);
