import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { GetParameterCommand, ParameterNotFound, SSMClient } from '@aws-sdk/client-ssm';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { DynamoRunStore, createAiRuns, isAiJob, type AiJob } from '@onlytools/ai-chat/server';
import { handle } from 'hono/aws-lambda';
import { announceAnswer } from './answer-push.ts';
import { createFoodLog } from './app.ts';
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

const sender = new WebPushSender(pushKeys, publicUrl ?? 'https://foodlog.onlytools.click');

const lambda = new LambdaClient({});
const runs = createAiRuns({
  store: new DynamoRunStore({
    client: DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } }),
    table,
    key: ({ owner, channel }) => ({ pk: `USER#${owner}`, sk: `AIRUN#${channel}` }),
  }),
  // This same function, called without waiting: it goes on when the page is closed.
  dispatch: async (job) => {
    await lambda.send(
      new InvokeCommand({
        FunctionName: process.env.AWS_LAMBDA_FUNCTION_NAME,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify(job)),
      }),
    );
  },
  ...(pushKeysParam ? { onUnseen: (run) => announceAnswer({ repo, sender, now: new Date() }, run) } : {}),
});

const { app, answer } = createFoodLog({
  repo,
  runs,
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

/** API Gateway requests, the assistant's background answers, and the hourly EventBridge event that sends reminders. */
export const handler = (
  event: Parameters<typeof http>[0] | AiJob | { job: 'reminders' },
  context: Parameters<typeof http>[1],
) => {
  if (isAiJob(event)) return answer(event);
  return 'job' in event ? runReminders({ repo, sender, now: new Date() }) : http(event, context);
};
