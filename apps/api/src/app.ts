import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { ulid } from 'ulid';
import {
  AssistantRequestSchema,
  WeightNoteRequestSchema,
  type AssistantMessage,
  type AssistantMessagesResponse,
  type AssistantAskResponse,
  type AssistantRun,
  type AssistantRunResponse,
  ActivityQuerySchema,
  HEALTH_SYNC_DAYS,
  HealthConnectRequestSchema,
  HealthSyncRequestSchema,
  type HealthStatus,
  type HealthSyncResponse,
  BURNED_KCAL_MAX,
  MOVE_GOAL_DEFAULT,
  PutBurnedRequestSchema,
  PutMoveGoalRequestSchema,
  type ActivityResponse,
  type BurnedDay,
  type DiaryDay,
  AttachPhotoRequestSchema,
  PHOTOS_PER_USER_MAX,
  type ItemType,
  type PhotoResponse,
  CreateDiaryEntryRequestSchema,
  type CreateDiaryEntryRequest,
  CreateDishRequestSchema,
  UlidSchema,
  UpdateDishRequestSchema,
  type Dish,
  type DishIngredient,
  CreateProductRequestSchema,
  HTTP_STATUS_BY_ERROR_CODE,
  IsoDateSchema,
  ProductIdSchema,
  PushSubscriptionSchema,
  PushUnsubscribeSchema,
  type PushKeyResponse,
  RejectRequestSchema,
  type ModerationQueueItem,
  ScanImageRequestSchema,
  LogPlateRequestSchema,
  PlateScanRequestSchema,
  type LogPlateRequest,
  type LogPlateResponse,
  type PlateScanResponse,
  type ScanResponse,
  PutProfileRequestSchema,
  PutWeightRequestSchema,
  SearchQuerySchema,
  type SearchQuery,
  StatsQuerySchema,
  UpdateDiaryEntryRequestSchema,
  type UpdateDiaryEntryRequest,
  UpdateProductRequestSchema,
  WeightQuerySchema,
  type CatalogItem,
  type DiaryEntry,
  type ErrorCode,
  type IsoDate,
  type ItemRef,
  type Product,
  type Profile,
  type ProfileResponse,
  type Targets,
  type WeightEntry,
} from '@foodlog/contracts';
import {
  DomainError,
  addDays,
  applyModeration,
  deletionMode,
  hasKcalMismatch,
  type ModerationActor,
  type ModerationEvent,
  computeDish,
  computeTargets,
  deriveRecents,
  initialModerationState,
  matchesAllPrefixes,
  normalizeLabel,
  normalizePlate,
  plateNameKey,
  normalizeBarcode,
  recentsWindow,
  scaleNutrients,
  summarizeDay,
  sumNutrients,
} from '@foodlog/domain';
import { AiBusyError, type AiJob, type AiRuns, type RunRef } from '@onlytools/ai-chat/server';
import { askAssistant, noteWeight, type AssistantDeps } from './assistant.ts';
import { DEFAULT_PLAN_LIMITS, UPGRADE_URL, limitsFor, type PlanLimits } from './plans.ts';
import { ACCESS_GROUP, ADMIN_GROUP, claimsFrom, type AuthUser } from './auth.ts';
import { HealthAccessLost } from './ports.ts';
import type {
  ChatModel,
  HealthSource,
  Clock,
  FoodFacts,
  LabelReader,
  OffProduct,
  PlateReader,
  PhotoStore,
  Repository,
  ScanLimits,
  StoredDish,
  StoredProduct,
} from './ports.ts';

export type Deps = {
  repo: Repository;
  off: FoodFacts;
  clock: Clock;
  /** Free/Plus limits (SSM /onlytools/plans/limits in production). */
  planLimits?: () => Promise<PlanLimits>;
  /** Reads label photos; scanning answers UPSTREAM_UNAVAILABLE without it. */
  labels?: LabelReader;
  /** Estimates the foods on a plate photo; shares the label scans' daily limits. */
  plates?: PlateReader;
  scanLimits?: ScanLimits;
  /** Powers the assistant chat; its endpoints answer UPSTREAM_UNAVAILABLE without it. */
  assistant?: ChatModel;
  /** Keeps the assistant answering in the background; required for the chat, like `assistant`. */
  runs?: AiRuns;
  /** false while payments are paused: no Free/Plus limits beyond an abuse cap, and no upgrade offers. Default true. */
  paymentsEnabled?: boolean;
  /** Item photos; the photo endpoints answer UPSTREAM_UNAVAILABLE without it. */
  photos?: PhotoStore;
  /** The public push key browsers subscribe with; the push endpoints answer UPSTREAM_UNAVAILABLE without it. */
  pushKey?: () => Promise<string>;
  /** The site's own address; a Google sign-in may only come back to it. */
  publicUrl?: string;
  /** Google Health; without it the health endpoints say that nothing can be connected. */
  health?: HealthSource;
  /** Resolves the caller; production reads API Gateway JWT claims. */
  identify?: (c: Context) => AuthUser | null;
};

type Env = { Variables: { user: AuthUser } };

/** perUser here is only a fallback; the plan decides it per request. */
export const DEFAULT_SCAN_LIMITS: ScanLimits = { perUser: 3, global: 300 };

/** Assistant messages per UTC day: an abuse cap that also bounds the model bill. */
const CHAT_LIMITS: ScanLimits = { perUser: 100, global: 500 };
const CHAT_DAYS = 90;
const CHAT_SHOWN = 60;
const CHAT_REMEMBERED = 12;

/** A device that has not opened FoodLog for this long stops getting reminders. */
const PUSH_DEVICE_DAYS = 180;

/** Opening the app twice in a row does not ask Google twice. */
const HEALTH_SYNC_EVERY_MS = 2 * 60_000;

const fail = (code: ErrorCode, message: string, details?: unknown): never => {
  throw new DomainError(code, message, details);
};

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) fail('VALIDATION', 'Invalid request', z.treeifyError(r.error));
  return (r as { data: T }).data;
}

const offId = (barcode: string) => `off-${barcode}`;

/** The caller's photo URLs, keyed by `photoRef(type, id)`. */
type PhotoUrls = ReadonlyMap<string, string>;
const NO_PHOTOS: PhotoUrls = new Map();
const photoRef = (type: ItemType, id: string) => `${type}:${id}`;
const photoOf = (photos: PhotoUrls, type: ItemType, id: string) => {
  const url = photos.get(photoRef(type, id));
  return url ? { photoUrl: url } : {};
};

function toProduct(p: StoredProduct, uid: string, photos: PhotoUrls = NO_PHOTOS): Product {
  return {
    ...photoOf(photos, 'product', p.id),
    id: p.id,
    name: p.name,
    ...(p.brand ? { brand: p.brand } : {}),
    ...(p.barcode ? { barcode: p.barcode } : {}),
    ...(p.servingSizeG ? { servingSizeG: p.servingSizeG } : {}),
    per100g: p.per100g,
    source: p.source,
    status: p.status,
    ...(p.rejectReason ? { rejectReason: p.rejectReason } : {}),
    isOwn: p.ownerId === uid,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

function toCatalogItem(p: StoredProduct, uid: string, photos: PhotoUrls = NO_PHOTOS): CatalogItem {
  return {
    ...photoOf(photos, 'product', p.id),
    type: 'product',
    id: p.id,
    name: p.name,
    ...(p.brand ? { brand: p.brand } : {}),
    ...(p.servingSizeG ? { servingSizeG: p.servingSizeG } : {}),
    per100g: p.per100g,
    source: p.source,
    status: p.status,
    isOwn: p.ownerId === uid,
    isFavorite: false,
  };
}

function offToStored(o: OffProduct, now: string): StoredProduct {
  return {
    id: offId(o.barcode),
    name: o.name,
    ...(o.brand ? { brand: o.brand } : {}),
    barcode: o.barcode,
    ...(o.servingSizeG ? { servingSizeG: o.servingSizeG } : {}),
    per100g: o.per100g,
    source: 'off',
    status: 'approved',
    createdAt: now,
    updatedAt: now,
  };
}

function withoutOwner<T extends { ownerId?: string }>(item: T): T {
  const copy = { ...item };
  delete copy.ownerId;
  return copy;
}

/** A catalog item the caller may see: public, or their own. */
const visibleTo = (p: { status: string; ownerId?: string }, uid: string) =>
  p.status === 'approved' || p.ownerId === uid;

function toDish(d: StoredDish, uid: string, photos: PhotoUrls = NO_PHOTOS): Dish {
  return {
    ...photoOf(photos, 'dish', d.id),
    id: d.id,
    name: d.name,
    ingredients: d.ingredients as DishIngredient[],
    ...(d.cookedWeightG ? { cookedWeightG: d.cookedWeightG } : {}),
    totals: d.totals,
    weightG: d.weightG,
    per100g: d.per100g,
    status: d.status,
    ...(d.rejectReason ? { rejectReason: d.rejectReason } : {}),
    isOwn: d.ownerId === uid,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

function dishItem(d: StoredDish, uid: string, photos: PhotoUrls = NO_PHOTOS): CatalogItem {
  return {
    ...photoOf(photos, 'dish', d.id),
    type: 'dish',
    id: d.id,
    name: d.name,
    per100g: d.per100g,
    source: 'user',
    status: d.status,
    isOwn: d.ownerId === uid,
    isFavorite: false,
  };
}

/** What the background worker needs to answer; stored with the run, so it holds no email. */
type AssistantInput = {
  req: z.output<typeof AssistantRequestSchema>;
  groups: string[];
  questionId: string;
  asked: number;
};

export const createApp = (deps: Deps) => createFoodLog(deps).app;

/** The HTTP API and the background worker that writes the assistant's answers. */
export function createFoodLog(deps: Deps) {
  const { repo, off, clock } = deps;
  const identify = deps.identify ?? ((c: Context) => claimsFrom(c.env?.event));
  const nowIso = () => clock().toISOString();
  const planLimits = deps.planLimits ?? (() => Promise.resolve(DEFAULT_PLAN_LIMITS));
  const paymentsEnabled = deps.paymentsEnabled ?? true;
  const limitsOf = async (u: Pick<AuthUser, 'groups'>) => limitsFor(u.groups, await planLimits(), paymentsEnabled);
  /** Free history expires `historyDays` after the entry's own date; Plus history has no TTL. */
  const expiresFor = async (u: Pick<AuthUser, 'groups'>, date: IsoDate): Promise<number | undefined> => {
    const { historyDays } = await limitsOf(u);
    if (historyDays === null) return undefined;
    return Math.floor(Date.parse(`${date}T00:00:00Z`) / 1000) + historyDays * 86_400;
  };
  const today = () => nowIso().slice(0, 10);

  /** Every photo the caller has added: one query on their own partition. */
  async function photoUrls(uid: string): Promise<PhotoUrls> {
    const store = deps.photos;
    if (!store) return NO_PHOTOS;
    const list = await repo.listPhotos(uid);
    return new Map(list.map((p) => [photoRef(p.type, p.itemId), store.url(p.key)]));
  }

  async function photoUrlOf(uid: string, type: ItemType, id: string): Promise<PhotoUrls> {
    const store = deps.photos;
    if (!store) return NO_PHOTOS;
    const p = await repo.getPhoto(uid, type, id);
    return p ? new Map([[photoRef(type, id), store.url(p.key)]]) : NO_PHOTOS;
  }

  async function dropPhoto(uid: string, type: ItemType, id: string) {
    const store = deps.photos;
    if (!store) return;
    const p = await repo.getPhoto(uid, type, id);
    if (!p) return;
    await repo.deletePhoto(uid, type, id);
    await store.remove(p.key);
  }

  /** Looks a product up locally, then in Open Food Facts for `off-<ean>` ids (cached on first use). */
  async function resolveProduct(id: string, uid: string): Promise<StoredProduct> {
    const found = await repo.getProduct(id);
    if (found && visibleTo(found, uid)) return found;
    if (!found && id.startsWith('off-')) {
      const o = await off.byBarcode(id.slice(4)).catch(() => null);
      if (o) {
        const stored = offToStored(o, nowIso());
        await repo.putProduct(stored);
        return stored;
      }
    }
    return fail('NOT_FOUND', 'Product not found');
  }

  async function resolveDish(id: string, uid: string): Promise<StoredDish> {
    const d = await repo.getDish(id);
    if (!d || !visibleTo(d, uid)) return fail('NOT_FOUND', 'Dish not found');
    return d;
  }

  /** Snapshots each ingredient's name and values, then recomputes totals server-side. */
  async function buildDishContent(
    uid: string,
    req: { name: string; ingredients: { productId: string; grams: number }[]; cookedWeightG?: number },
  ) {
    const ingredients = await Promise.all(
      req.ingredients.map(async (i) => {
        const p = await resolveProduct(i.productId, uid);
        return { productId: p.id, grams: i.grams, name: p.name, per100g: p.per100g };
      }),
    );
    const computed = computeDish(ingredients, req.cookedWeightG);
    return {
      name: req.name,
      ingredients,
      ...(req.cookedWeightG ? { cookedWeightG: req.cookedWeightG } : {}),
      ...computed,
    };
  }

  async function effectiveTargets(uid: string, profile: Profile | null): Promise<Targets | null> {
    if (!profile) return null;
    if (profile.targetsManual) return profile.targets;
    const weight = await repo.latestWeight(uid);
    if (!weight) return profile.targets;
    return computeTargets({ ...profile, weightKg: weight.kg, currentYear: clock().getUTCFullYear() });
  }

  const app = new Hono<Env>().basePath('/api');

  app.onError((err, c) => {
    if (err instanceof DomainError) {
      return c.json(
        { error: { code: err.code, message: err.message, details: err.details } },
        HTTP_STATUS_BY_ERROR_CODE[err.code] as 400,
      );
    }
    console.error(err);
    return c.json({ error: { code: 'INTERNAL', message: 'Something went wrong' } }, 500);
  });

  app.use('*', async (c, next) => {
    const user = identify(c);
    if (!user) return c.json({ error: { code: 'FORBIDDEN', message: 'unauthorized' } }, 401);
    c.set('user', user);
    if (c.req.path === '/api/me') return next();
    const isAdmin = user.groups.includes(ADMIN_GROUP);
    if (!user.groups.includes(ACCESS_GROUP) && !isAdmin) fail('FORBIDDEN', 'no_access');
    if (c.req.path.startsWith('/api/admin/') && !isAdmin) fail('FORBIDDEN', 'admin only');
    return next();
  });

  app.get('/me', async (c) => {
    const u = c.get('user');
    const limits = await limitsOf(u);
    return c.json({
      plan: limits.plan,
      limits: { labelScansPerDay: limits.labelScansPerDay, historyDays: limits.historyDays },
      upgradeUrl: UPGRADE_URL,
      paymentsEnabled,
      email: u.email,
      hasAccess: u.groups.includes(ACCESS_GROUP) || u.groups.includes(ADMIN_GROUP),
      isAdmin: u.groups.includes(ADMIN_GROUP),
    });
  });

  // ---- profile & weight ----
  app.get('/profile', async (c) => {
    const uid = c.get('user').sub;
    const [profile, weight] = await Promise.all([repo.getProfile(uid), repo.latestWeight(uid)]);
    const suggested =
      profile && weight
        ? computeTargets({ ...profile, weightKg: weight.kg, currentYear: clock().getUTCFullYear() })
        : null;
    const body: ProfileResponse = {
      profile: profile ? { ...profile, targets: (await effectiveTargets(uid, profile)) ?? profile.targets } : null,
      currentWeightKg: weight?.kg ?? null,
      suggestedTargets: suggested,
    };
    return c.json(body);
  });

  app.put('/profile', async (c) => {
    const uid = c.get('user').sub;
    const req = parse(PutProfileRequestSchema, await c.req.json());
    let targets: Targets;
    if (req.targetsManual && req.targets) targets = req.targets;
    else {
      const weight = await repo.latestWeight(uid);
      if (!weight) return fail('VALIDATION', 'Add your weight first to calculate targets');
      targets = computeTargets({ ...req, weightKg: weight.kg, currentYear: clock().getUTCFullYear() });
    }
    const goalWeightKg =
      req.goalWeightKg === undefined ? (await repo.getProfile(uid))?.goalWeightKg : (req.goalWeightKg ?? undefined);
    const profile: Profile = {
      sex: req.sex,
      birthYear: req.birthYear,
      heightCm: req.heightCm,
      activity: req.activity,
      goal: req.goal,
      locale: req.locale,
      targetsManual: req.targetsManual,
      targets,
      ...(goalWeightKg === undefined ? {} : { goalWeightKg }),
    };
    await repo.putProfile(uid, profile);
    return c.json({ profile });
  });

  app.get('/weight', async (c) => {
    const q = parse(WeightQuerySchema, c.req.query());
    return c.json({ entries: await repo.listWeights(c.get('user').sub, q.from, q.to) });
  });

  /** Without `bodyFatPct` the day keeps the body fat it has; null removes it. */
  async function saveWeight(user: AuthUser, date: IsoDate, kg: number, bodyFatPct?: number | null): Promise<WeightEntry> {
    const fat = bodyFatPct === undefined ? (await repo.listWeights(user.sub, date, date))[0]?.bodyFatPct : bodyFatPct;
    const entry: WeightEntry = { date, kg, ...(fat === undefined || fat === null ? {} : { bodyFatPct: fat }) };
    await repo.putWeight(user.sub, entry, await expiresFor(user, date));
    return entry;
  }

  app.put('/weight/:date', async (c) => {
    const date = parse(IsoDateSchema, c.req.param('date'));
    const { kg, bodyFatPct } = parse(PutWeightRequestSchema, await c.req.json());
    return c.json(await saveWeight(c.get('user'), date, kg, bodyFatPct));
  });

  app.delete('/weight/:date', async (c) => {
    await repo.deleteWeight(c.get('user').sub, parse(IsoDateSchema, c.req.param('date')));
    return c.body(null, 204);
  });

  // ---- meal reminders: devices that asked for a push at 9, 14 and 19 local time ----
  app.get('/push', async (c) => {
    if (!deps.pushKey) return fail('UPSTREAM_UNAVAILABLE', 'push is not configured');
    const body: PushKeyResponse = { publicKey: await deps.pushKey() };
    return c.json(body);
  });

  app.put('/push', async (c) => {
    const req = parse(PushSubscriptionSchema, await c.req.json().catch(() => null));
    const expiresAt = Math.floor(clock().getTime() / 1000) + PUSH_DEVICE_DAYS * 86_400;
    await repo.putPushDevice({ ...req, uid: c.get('user').sub, updatedAt: nowIso() }, expiresAt);
    return c.body(null, 204);
  });

  app.delete('/push', async (c) => {
    const { endpoint } = parse(PushUnsubscribeSchema, await c.req.json().catch(() => null));
    await repo.deletePushDevice(c.get('user').sub, endpoint);
    return c.body(null, 204);
  });

  // ---- diary ----
  async function dayView(uid: string, date: IsoDate): Promise<DiaryDay> {
    const [entries, profile, activity, burned] = await Promise.all([
      repo.listEntries(uid, date, date),
      repo.getProfile(uid),
      repo.getActivity(uid),
      repo.getBurned(uid, date),
    ]);
    entries.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return {
      date,
      entries,
      ...summarizeDay(entries),
      targets: await effectiveTargets(uid, profile),
      burned: {
        kcal: burned?.kcal ?? null,
        goalKcal: activity?.goalKcal ?? MOVE_GOAL_DEFAULT,
        ...(burned?.source === 'google' ? { source: burned.source } : {}),
      },
    };
  }

  app.get('/diary/:date', async (c) =>
    c.json(await dayView(c.get('user').sub, parse(IsoDateSchema, c.req.param('date')))),
  );

  /** What an entry keeps of its product or dish: later changes to the product do not touch the diary. */
  async function entrySource(uid: string, item: ItemRef): Promise<Pick<DiaryEntry, 'item' | 'name' | 'per100g'>> {
    const source = item.type === 'dish' ? await resolveDish(item.id, uid) : await resolveProduct(item.id, uid);
    const brand = 'brand' in source ? source.brand : undefined;
    return {
      item: { type: item.type, id: source.id } as ItemRef,
      name: brand ? `${source.name} · ${brand}` : source.name,
      per100g: source.per100g,
    };
  }

  async function addEntry(user: AuthUser, date: IsoDate, req: CreateDiaryEntryRequest): Promise<DiaryEntry> {
    const uid = user.sub;
    const source = await entrySource(uid, req.item);
    const entry: DiaryEntry = {
      id: ulid(clock().getTime()),
      date,
      meal: req.meal,
      ...source,
      grams: req.grams,
      nutrients: scaleNutrients(source.per100g, req.grams),
      createdAt: nowIso(),
    };
    await repo.putEntry(uid, entry, await expiresFor(user, date));
    return entry;
  }

  app.post('/diary/:date/entries', async (c) => {
    const date = parse(IsoDateSchema, c.req.param('date'));
    const req = parse(CreateDiaryEntryRequestSchema, await c.req.json());
    return c.json(await addEntry(c.get('user'), date, req), 201);
  });

  async function changeEntry(
    user: AuthUser,
    date: IsoDate,
    id: string,
    req: UpdateDiaryEntryRequest,
  ): Promise<DiaryEntry> {
    const entry = await repo.getEntry(user.sub, date, id);
    if (!entry) return fail('NOT_FOUND', 'Entry not found');
    const grams = req.grams ?? entry.grams;
    const source = req.item ? await entrySource(user.sub, req.item) : entry;
    const updated: DiaryEntry = {
      ...entry,
      item: source.item,
      name: source.name,
      per100g: source.per100g,
      meal: req.meal ?? entry.meal,
      grams,
      nutrients: scaleNutrients(source.per100g, grams),
    };
    await repo.putEntry(user.sub, updated, await expiresFor(user, date));
    return updated;
  }

  app.patch('/diary/:date/entries/:id', async (c) => {
    const date = parse(IsoDateSchema, c.req.param('date'));
    const req = parse(UpdateDiaryEntryRequestSchema, await c.req.json());
    return c.json(await changeEntry(c.get('user'), date, c.req.param('id'), req));
  });

  app.delete('/diary/:date/entries/:id', async (c) => {
    const date = parse(IsoDateSchema, c.req.param('date'));
    await repo.deleteEntry(c.get('user').sub, date, c.req.param('id'));
    return c.body(null, 204);
  });

  app.get('/stats', async (c) => {
    const uid = c.get('user').sub;
    const q = parse(StatsQuerySchema, c.req.query());
    const [entries, profile] = await Promise.all([
      repo.listEntries(uid, q.from, q.to),
      repo.getProfile(uid),
    ]);
    const byDay = new Map<string, DiaryEntry[]>();
    for (const e of entries) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
    const days = [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, list]) => ({ date, totals: sumNutrients(list.map((e) => e.nutrients)) }));
    return c.json({ days, targets: await effectiveTargets(uid, profile) });
  });

  // ---- burned calories, typed in by the person ----
  app.get('/activity', async (c) => {
    const uid = c.get('user').sub;
    const q = parse(ActivityQuerySchema, c.req.query());
    const [activity, days] = await Promise.all([repo.getActivity(uid), repo.listBurned(uid, q.from, q.to)]);
    const body: ActivityResponse = {
      goalKcal: activity?.goalKcal ?? MOVE_GOAL_DEFAULT,
      days,
    };
    return c.json(body);
  });

  app.put('/activity/goal', async (c) => {
    const uid = c.get('user').sub;
    const { goalKcal } = parse(PutMoveGoalRequestSchema, await c.req.json().catch(() => null));
    await repo.putActivity(uid, { goalKcal });
    return c.json({ goalKcal });
  });

  app.put('/burned/:date', async (c) => {
    const date = parse(IsoDateSchema, c.req.param('date'));
    const { kcal } = parse(PutBurnedRequestSchema, await c.req.json().catch(() => null));
    const day: BurnedDay = { date, kcal, updatedAt: nowIso(), source: 'manual' };
    await repo.putBurned(c.get('user').sub, day, await expiresFor(c.get('user'), date));
    return c.json(day);
  });

  app.delete('/burned/:date', async (c) => {
    await repo.deleteBurned(c.get('user').sub, parse(IsoDateSchema, c.req.param('date')));
    return c.body(null, 204);
  });

  // ---- burned calories read from Google Health ----
  app.get('/health', async (c) => {
    const link = deps.health ? await repo.getHealthLink(c.get('user').sub) : null;
    const body: HealthStatus = {
      clientId: deps.health ? await deps.health.clientId().catch(() => null) : null,
      state: !link ? 'off' : link.expired ? 'expired' : 'connected',
      syncedAt: link?.syncedAt ?? null,
    };
    return c.json(body);
  });

  app.put('/health/google', async (c) => {
    const health = deps.health ?? fail('UPSTREAM_UNAVAILABLE', 'Google Health is not configured');
    const req = parse(HealthConnectRequestSchema, await c.req.json().catch(() => null));
    // The code is only good for the address Google sent the browser back to, and that must be ours.
    if (deps.publicUrl && req.redirectUri !== `${deps.publicUrl}/health`) fail('VALIDATION', 'Unknown redirect address');
    const uid = c.get('user').sub;
    const old = await repo.getHealthLink(uid);
    let token: string;
    try {
      token = await health.connect(req.code, req.redirectUri);
    } catch (err) {
      if (err instanceof HealthAccessLost) return fail('CONFLICT', 'Google did not give the access');
      console.error('health connect failed', err instanceof Error ? err.message : err);
      return fail('UPSTREAM_UNAVAILABLE', 'Google Health did not answer');
    }
    await repo.putHealthLink(uid, { token, connectedAt: nowIso() });
    if (old) await health.disconnect(old.token).catch(() => undefined);
    return c.body(null, 204);
  });

  app.delete('/health/google', async (c) => {
    const uid = c.get('user').sub;
    const link = await repo.getHealthLink(uid);
    if (link) {
      await repo.deleteHealthLink(uid);
      await deps.health?.disconnect(link.token).catch(() => undefined);
    }
    return c.body(null, 204);
  });

  /** Copies the last week from Google. A number the person typed in for a day stays. */
  app.post('/health/sync', async (c) => {
    const user = c.get('user');
    const { today: day } = parse(HealthSyncRequestSchema, await c.req.json().catch(() => null));
    // The person's day can be a day ahead of or behind UTC, never further.
    if (day < addDays(today(), -1) || day > addDays(today(), 1)) fail('VALIDATION', 'today is not today');
    const link = deps.health ? await repo.getHealthLink(user.sub) : null;
    const done = (state: HealthSyncResponse['state'], changed = 0) => c.json({ state, changed } satisfies HealthSyncResponse);
    if (!deps.health || !link) return done('off');
    if (link.expired) return done('expired');
    if (link.syncedAt && clock().getTime() - Date.parse(link.syncedAt) < HEALTH_SYNC_EVERY_MS) return done('connected');
    const from = addDays(day, 1 - HEALTH_SYNC_DAYS);
    let days;
    try {
      days = await deps.health.daily(link.token, from, addDays(day, 1));
    } catch (err) {
      if (err instanceof HealthAccessLost) {
        await repo.putHealthLink(user.sub, { ...link, expired: true });
        return done('expired');
      }
      console.error('health sync failed', err instanceof Error ? err.message : err);
      return fail('UPSTREAM_UNAVAILABLE', 'Google Health did not answer');
    }
    const saved = new Map((await repo.listBurned(user.sub, from, day)).map((d) => [d.date, d]));
    let changed = 0;
    for (const d of days) {
      if (d.date < from || d.date > day || d.kcal > BURNED_KCAL_MAX) continue;
      const old = saved.get(d.date);
      // Google has nothing for a day until the phone uploads it: an empty day never wipes a number.
      if (old ? old.source !== 'google' || old.kcal === d.kcal : d.kcal === 0) continue;
      await repo.putBurned(user.sub, { date: d.date, kcal: d.kcal, updatedAt: nowIso(), source: 'google' }, await expiresFor(user, d.date));
      changed += 1;
    }
    await repo.putHealthLink(user.sub, { ...link, syncedAt: nowIso() });
    return done('connected', changed);
  });

  // ---- catalog ----
  async function recents(uid: string): Promise<CatalogItem[]> {
    const w = recentsWindow(today());
    const [entries, photos] = await Promise.all([repo.listEntries(uid, w.from, w.to), photoUrls(uid)]);
    const items = await Promise.all(
      deriveRecents(entries).map(async (r): Promise<CatalogItem | null> => {
        if (r.type === 'dish') {
          const d = await repo.getDish(r.id);
          return d && visibleTo(d, uid) ? dishItem(d, uid, photos) : null;
        }
        const p = await repo.getProduct(r.id);
        return p && visibleTo(p, uid) ? toCatalogItem(p, uid, photos) : null;
      }),
    );
    return items.filter((i): i is CatalogItem => i !== null);
  }

  app.get('/recents', async (c) => c.json({ items: await recents(c.get('user').sub) }));

  async function searchItems(uid: string, q: SearchQuery): Promise<CatalogItem[]> {
    const query = q.q.trim();
    if (!query) return recents(uid);
    const [ownDishes, shared, photos] = await Promise.all([
      q.type === 'product' ? Promise.resolve([]) : repo.listOwnDishes(uid),
      repo.listCatalog('approved'),
      photoUrls(uid),
    ]);
    const othersDishes = q.type === 'product' ? [] : shared.dishes.filter((d) => d.ownerId !== uid);
    const dishes = [...ownDishes, ...othersDishes]
      .filter((d) => matchesAllPrefixes(d.name, query))
      .map((d) => dishItem(d, uid, photos));
    if (q.type === 'dish') return dishes;

    const barcode = /^\d{8,14}$/.test(query) ? normalizeBarcode(query) : undefined;
    const [own, remote] = await Promise.all([
      repo.listOwnProducts(uid),
      barcode
        ? off.byBarcode(barcode).then((p) => (p ? [p] : []), () => [])
        : off.search(query).catch((err: unknown) => {
            console.warn('OFF search failed', err);
            return [] as OffProduct[];
          }),
    ]);
    const mine = [...own, ...shared.products.filter((p) => p.ownerId !== uid)].filter((p) =>
      barcode ? p.barcode === barcode : matchesAllPrefixes(`${p.name} ${p.brand ?? ''}`, query),
    );
    const now = nowIso();
    const items = [
      ...dishes,
      ...mine.map((p) => toCatalogItem(p, uid, photos)),
      ...remote.map((o) => toCatalogItem(offToStored(o, now), uid, photos)),
    ];
    return items.slice(0, 40);
  }

  app.get('/search', async (c) =>
    c.json({ items: await searchItems(c.get('user').sub, parse(SearchQuerySchema, c.req.query())) }),
  );

  app.get('/products/barcode/:ean', async (c) => {
    const uid = c.get('user').sub;
    const barcode = normalizeBarcode(c.req.param('ean'));
    if (!barcode) return fail('VALIDATION', 'Invalid barcode');
    const local = (await repo.findByBarcode(barcode)).filter((p) => visibleTo(p, uid));
    const pick = local.find((p) => p.status === 'approved') ?? local[0];
    const found = pick ?? (await resolveProduct(offId(barcode), uid));
    return c.json(toProduct(found, uid, await photoUrlOf(uid, 'product', found.id)));
  });

  app.get('/me/items', async (c) => {
    const uid = c.get('user').sub;
    const [products, dishes, photos] = await Promise.all([
      repo.listOwnProducts(uid),
      repo.listOwnDishes(uid),
      photoUrls(uid),
    ]);
    return c.json({
      products: products.map((p) => toProduct(p, uid, photos)),
      dishes: dishes.map((d) => toDish(d, uid, photos)),
    });
  });

  app.post('/products', async (c) => {
    const uid = c.get('user').sub;
    const req = parse(CreateProductRequestSchema, await c.req.json());
    const now = nowIso();
    const state = initialModerationState(req.publish, now);
    const product: StoredProduct = {
      id: ulid(clock().getTime()),
      name: req.name,
      ...(req.brand ? { brand: req.brand } : {}),
      ...(req.barcode ? { barcode: req.barcode } : {}),
      ...(req.servingSizeG ? { servingSizeG: req.servingSizeG } : {}),
      per100g: req.per100g,
      source: 'user',
      ownerId: uid,
      status: state.status,
      createdAt: now,
      updatedAt: now,
    };
    await repo.putProduct(product);
    return c.json(toProduct(product, uid), 201);
  });

  app.get('/products/:id', async (c) => {
    const uid = c.get('user').sub;
    const p = await resolveProduct(parse(ProductIdSchema, c.req.param('id')), uid);
    return c.json(toProduct(p, uid, await photoUrlOf(uid, 'product', p.id)));
  });

  async function ownProduct(id: string, uid: string): Promise<StoredProduct> {
    const p = await repo.getProduct(id);
    if (!p || p.ownerId !== uid) return fail('NOT_FOUND', 'Product not found');
    return p;
  }

  app.put('/products/:id', async (c) => {
    const uid = c.get('user').sub;
    const p = await ownProduct(c.req.param('id'), uid);
    if (p.status === 'approved') return fail('CONFLICT', 'Published products cannot be edited yet');
    const req = parse(UpdateProductRequestSchema, await c.req.json());
    const updated: StoredProduct = {
      id: p.id,
      source: p.source,
      ownerId: uid,
      status: p.status,
      createdAt: p.createdAt,
      updatedAt: nowIso(),
      name: req.name,
      ...(req.brand ? { brand: req.brand } : {}),
      ...(req.barcode ? { barcode: req.barcode } : {}),
      ...(req.servingSizeG ? { servingSizeG: req.servingSizeG } : {}),
      per100g: req.per100g,
    };
    await repo.putProduct(updated);
    return c.json(toProduct(updated, uid, await photoUrlOf(uid, 'product', updated.id)));
  });

  app.delete('/products/:id', async (c) => {
    const uid = c.get('user').sub;
    const p = await ownProduct(c.req.param('id'), uid);
    if (p.status === 'approved') return fail('CONFLICT', 'Published products cannot be deleted');
    await repo.deleteProduct(p.id);
    await dropPhoto(uid, 'product', p.id);
    return c.body(null, 204);
  });

  // ---- dishes ----
  app.post('/dishes', async (c) => {
    const uid = c.get('user').sub;
    const req = parse(CreateDishRequestSchema, await c.req.json());
    const now = nowIso();
    const dish: StoredDish = {
      id: ulid(clock().getTime()),
      ownerId: uid,
      ...(await buildDishContent(uid, req)),
      status: initialModerationState(req.publish, now).status,
      createdAt: now,
      updatedAt: now,
    };
    await repo.putDish(dish);
    return c.json(toDish(dish, uid), 201);
  });

  app.get('/dishes/:id', async (c) => {
    const uid = c.get('user').sub;
    const d = await resolveDish(parse(UlidSchema, c.req.param('id')), uid);
    return c.json(toDish(d, uid, await photoUrlOf(uid, 'dish', d.id)));
  });

  async function ownDish(id: string, uid: string): Promise<StoredDish> {
    const d = await repo.getDish(id);
    if (!d || d.ownerId !== uid) return fail('NOT_FOUND', 'Dish not found');
    return d;
  }

  app.put('/dishes/:id', async (c) => {
    const uid = c.get('user').sub;
    const d = await ownDish(c.req.param('id'), uid);
    if (d.status === 'approved') return fail('CONFLICT', 'Published dishes cannot be edited yet');
    const req = parse(UpdateDishRequestSchema, await c.req.json());
    const updated: StoredDish = {
      id: d.id,
      ownerId: uid,
      status: d.status,
      createdAt: d.createdAt,
      updatedAt: nowIso(),
      ...(await buildDishContent(uid, req)),
    };
    await repo.putDish(updated);
    return c.json(toDish(updated, uid, await photoUrlOf(uid, 'dish', updated.id)));
  });

  app.delete('/dishes/:id', async (c) => {
    const uid = c.get('user').sub;
    const d = await ownDish(c.req.param('id'), uid);
    if (d.status === 'approved') return fail('CONFLICT', 'Published dishes cannot be deleted');
    await repo.deleteDish(d.id);
    await dropPhoto(uid, 'dish', d.id);
    return c.body(null, 204);
  });

  // ---- photos: one personal photo per product or dish, e.g. a cookie on a kitchen scale ----
  const photoStore = (): PhotoStore =>
    deps.photos ?? fail('UPSTREAM_UNAVAILABLE', 'photos are not configured');

  app.post('/photos/uploads', async (c) => {
    const store = photoStore();
    return c.json(await store.presignUpload(c.get('user').sub, ulid(clock().getTime())));
  });

  app.put('/photos/:type{product|dish}/:id', async (c) => {
    const store = photoStore();
    const uid = c.get('user').sub;
    const type = c.req.param('type') as ItemType;
    const { key } = parse(AttachPhotoRequestSchema, await c.req.json().catch(() => null));
    if (!key.startsWith(`uploads/${uid}/`)) return fail('FORBIDDEN', 'not your upload');
    const item =
      type === 'dish'
        ? await resolveDish(parse(UlidSchema, c.req.param('id')), uid)
        : await resolveProduct(parse(ProductIdSchema, c.req.param('id')), uid);
    const previous = await repo.getPhoto(uid, type, item.id);
    if (!previous && (await repo.listPhotos(uid)).length >= PHOTOS_PER_USER_MAX) {
      return fail('QUOTA_EXCEEDED', 'photo limit reached', { limit: PHOTOS_PER_USER_MAX });
    }
    const stored = await store.attach(key, uid, ulid(clock().getTime()));
    await repo.putPhoto(uid, { type, itemId: item.id, key: stored, updatedAt: nowIso() });
    if (previous) await store.remove(previous.key);
    const body: PhotoResponse = { photoUrl: store.url(stored) };
    return c.json(body);
  });

  app.delete('/photos/:type{product|dish}/:id', async (c) => {
    photoStore();
    await dropPhoto(c.get('user').sub, c.req.param('type') as ItemType, c.req.param('id'));
    return c.body(null, 204);
  });

  /** Counts one AI photo read (label or plate) against the plan's and the service's daily limits. */
  async function consumeScan(user: AuthUser): Promise<void> {
    const { plan, labelScansPerDay } = await limitsOf(user);
    const service = deps.scanLimits ?? DEFAULT_SCAN_LIMITS;
    // The plan sets the per-person limit; the service-wide cap still bounds the Bedrock bill.
    const limits = { perUser: labelScansPerDay ?? service.global, global: service.global };
    const twoDays = Math.floor(clock().getTime() / 1000) + 2 * 86_400;
    if (!(await repo.consumeScanQuota(user.sub, today(), limits, twoDays))) {
      fail('QUOTA_EXCEEDED', 'daily scan limit reached', {
        plan,
        limit: labelScansPerDay,
        ...(plan === 'free' && paymentsEnabled ? { upgradeUrl: UPGRADE_URL } : {}),
      });
    }
  }

  app.post('/scans', async (c) => {
    const req = parse(ScanImageRequestSchema, await c.req.json().catch(() => null));
    if (!deps.labels) return fail('UPSTREAM_UNAVAILABLE', 'label scanning is not configured');
    await consumeScan(c.get('user'));
    const reading = await deps.labels.read({ data: req.image, mediaType: req.mediaType });
    const result = normalizeLabel(reading, req.barcode);
    if (!result.ok) return fail('SCAN_UNREADABLE', 'could not read the label');
    const body: ScanResponse = { draft: result.draft, warnings: result.warnings };
    return c.json(body);
  });

  app.post('/plate-scans', async (c) => {
    const req = parse(PlateScanRequestSchema, await c.req.json().catch(() => null));
    if (!deps.plates) return fail('UPSTREAM_UNAVAILABLE', 'plate scanning is not configured');
    await consumeScan(c.get('user'));
    const reading = await deps.plates.read(
      { data: req.image, mediaType: req.mediaType },
      { language: req.language, ...(req.note ? { note: req.note } : {}) },
    );
    const result = normalizePlate(reading);
    if (!result.ok) return fail('SCAN_UNREADABLE', 'no food recognized');
    const body: PlateScanResponse = { items: result.items };
    return c.json(body);
  });

  // Each checked food becomes a private product of the caller, so it shows up in recents and
  // "My products" for next time. A private product of the same name is reused with the new values.
  async function logFoods(
    user: AuthUser,
    date: IsoDate,
    req: LogPlateRequest,
    /** `mine`: the values the person already has for that name win over the ones in the request. */
    values: 'request' | 'mine' = 'request',
  ): Promise<DiaryEntry[]> {
    const uid = user.sub;
    const own = new Map<string, StoredProduct>();
    for (const p of await repo.listOwnProducts(uid)) {
      if (p.status === 'private' && !p.barcode) own.set(plateNameKey(p.name), p);
    }
    const expiresAt = await expiresFor(user, date);
    const entries: DiaryEntry[] = [];
    for (const item of req.items) {
      const now = nowIso();
      const key = plateNameKey(item.name);
      const existing = own.get(key);
      const product: StoredProduct = existing
        ? { ...existing, per100g: values === 'mine' ? existing.per100g : item.per100g, updatedAt: now }
        : {
            id: ulid(clock().getTime()),
            name: item.name,
            per100g: item.per100g,
            source: 'user',
            ownerId: uid,
            status: 'private',
            createdAt: now,
            updatedAt: now,
          };
      await repo.putProduct(product);
      own.set(key, product);
      const entry: DiaryEntry = {
        id: ulid(clock().getTime()),
        date,
        meal: req.meal,
        item: { type: 'product', id: product.id },
        name: product.name,
        per100g: product.per100g,
        grams: item.grams,
        nutrients: scaleNutrients(product.per100g, item.grams),
        createdAt: now,
      };
      await repo.putEntry(uid, entry, expiresAt);
      entries.push(entry);
    }
    return entries;
  }

  app.post('/diary/:date/plate', async (c) => {
    const date = parse(IsoDateSchema, c.req.param('date'));
    const req = parse(LogPlateRequestSchema, await c.req.json());
    const body: LogPlateResponse = { entries: await logFoods(c.get('user'), date, req) };
    return c.json(body, 201);
  });

  // ---- the assistant: a chat that reads and writes this person's diary ----
  const assistantDeps = (user: AuthUser): AssistantDeps => ({
    model: deps.assistant ?? fail('UPSTREAM_UNAVAILABLE', 'the assistant is not configured'),
    day: (date) => dayView(user.sub, date),
    entries: (from, to) => repo.listEntries(user.sub, from, to),
    weights: (from, to) => repo.listWeights(user.sub, from, to),
    profile: () => repo.getProfile(user.sub),
    recents: () => recents(user.sub),
    search: (q) => searchItems(user.sub, { q, type: 'all' }),
    addEntry: (date, req) => addEntry(user, date, req),
    logFoods: (date, req) => logFoods(user, date, req, 'mine'),
    changeEntry: (date, id, req) => changeEntry(user, date, id, req),
    deleteEntry: (date, id) => repo.deleteEntry(user.sub, date, id),
    saveWeight: async (entry) => void (await saveWeight(user, entry.date, entry.kg)),
  });

  async function consumeChat(user: AuthUser): Promise<void> {
    const twoDays = Math.floor(clock().getTime() / 1000) + 2 * 86_400;
    if (!(await repo.consumeScanQuota(user.sub, today(), CHAT_LIMITS, twoDays, 'chat'))) {
      fail('QUOTA_EXCEEDED', 'daily message limit reached', { limit: CHAT_LIMITS.perUser });
    }
  }

  const chatMessage = (at: number, m: Pick<AssistantMessage, 'role' | 'text' | 'actions'>): AssistantMessage => ({
    id: ulid(at),
    createdAt: new Date(at).toISOString(),
    ...m,
  });
  const saveChat = (uid: string, m: AssistantMessage) =>
    repo.putChat(uid, m, Math.floor(clock().getTime() / 1000) + CHAT_DAYS * 86_400);

  app.get('/assistant/messages', async (c) => {
    const body: AssistantMessagesResponse = { messages: await repo.listChat(c.get('user').sub, CHAT_SHOWN) };
    return c.json(body);
  });

  const chatOf = (uid: string): RunRef => ({ owner: uid, channel: 'chat' });
  const aiRuns = () => deps.runs ?? fail('UPSTREAM_UNAVAILABLE', 'the assistant is not configured');

  /** Saves the question and answers it in the background; the page follows GET /assistant/run. */
  app.post('/assistant/messages', async (c) => {
    const user = c.get('user');
    const { requestId, ...req } = parse(AssistantRequestSchema, await c.req.json().catch(() => null));
    assistantDeps(user);
    const asked = clock().getTime();
    const question = chatMessage(asked, { role: 'user', text: req.text, actions: [] });
    const input: AssistantInput = { req, groups: user.groups, questionId: question.id, asked };
    try {
      const run = await aiRuns().start(chatOf(user.sub), {
        input,
        ...(requestId ? { requestId } : {}),
        before: async () => {
          await consumeChat(user);
          await saveChat(user.sub, question);
        },
      });
      const body: AssistantAskResponse = { messages: [question], run: run as AssistantRun };
      return c.json(body, 202);
    } catch (err) {
      if (err instanceof AiBusyError) return fail('CONFLICT', err.message);
      throw err;
    }
  });

  /** The answer being written now, or how the last one ended. */
  app.get('/assistant/run', async (c) => {
    const body: AssistantRunResponse = { run: (await aiRuns().current(chatOf(c.get('user').sub))) as AssistantRun | null };
    return c.json(body);
  });

  app.post('/assistant/run/stop', async (c) => {
    await aiRuns().stop(chatOf(c.get('user').sub));
    return c.body(null, 204);
  });

  app.post('/assistant/run/retry', async (c) => {
    const user = c.get('user');
    const run = await aiRuns().retry(chatOf(user.sub), () => consumeChat(user));
    if (!run) return fail('CONFLICT', 'there is nothing to ask again');
    const body: AssistantRunResponse = { run: run as AssistantRun };
    return c.json(body, 202);
  });

  /** The background side of POST /assistant/messages. */
  const answer = (job: AiJob) =>
    aiRuns().work<AssistantInput>(job, async (ctx) => {
      const { req, groups, questionId, asked } = ctx.input;
      const history = await repo.listChat(ctx.owner, CHAT_REMEMBERED + 1);
      const reply = await askAssistant(
        assistantDeps({ sub: ctx.owner, email: '', groups }),
        req,
        history.filter((m) => m.id !== questionId),
        ctx,
      );
      return {
        text: reply.text,
        save: () =>
          saveChat(ctx.owner, chatMessage(Math.max(clock().getTime(), asked + 1), { role: 'assistant', ...reply })),
      };
    });

  /** The assistant's reaction to a weight the person has just saved; it lands in the chat as well. */
  app.post('/assistant/weight', async (c) => {
    const user = c.get('user');
    const req = parse(WeightNoteRequestSchema, await c.req.json().catch(() => null));
    const assistant = assistantDeps(user);
    await consumeChat(user);
    const text = await noteWeight(assistant, req);
    if (text === null) return fail('NOT_FOUND', 'No weight saved for this day');
    const message = chatMessage(clock().getTime(), { role: 'assistant', text, actions: [] });
    await saveChat(user.sub, message);
    const body: AssistantMessagesResponse = { messages: [message] };
    return c.json(body, 201);
  });

  app.delete('/assistant/messages', async (c) => {
    const uid = c.get('user').sub;
    if (await deps.runs?.busy(chatOf(uid))) return fail('CONFLICT', 'an answer is being written');
    await deps.runs?.forget(chatOf(uid));
    await repo.clearChat(uid);
    return c.body(null, 204);
  });

  // ---- moderation: the author publishes, an admin approves, rejects or hides ----
  async function moderate<T extends StoredProduct | StoredDish>(
    item: T,
    event: ModerationEvent<null>,
    actor: ModerationActor,
    save: (next: T) => Promise<void>,
  ): Promise<T> {
    const state = { status: item.status, ...(item.rejectReason ? { rejectReason: item.rejectReason } : {}) };
    const r = applyModeration<null>(state, null, event, actor);
    if (!r.ok) return fail(r.code, r.message);
    const next: T = { ...item, status: r.state.status, updatedAt: nowIso() };
    if (r.state.rejectReason) next.rejectReason = r.state.rejectReason;
    else delete next.rejectReason;
    await save(next);
    return next;
  }
  const saveProduct = (p: StoredProduct) => repo.putProduct(p);
  const saveDish = (d: StoredDish) => repo.putDish(d);
  const authorEvent = (action: string): ModerationEvent<null> =>
    action === 'publish' ? { type: 'publish', at: nowIso() } : { type: 'unpublish' };

  app.post('/products/:id/:action{publish|unpublish}', async (c) => {
    const uid = c.get('user').sub;
    const p = await ownProduct(c.req.param('id'), uid);
    return c.json(toProduct(await moderate(p, authorEvent(c.req.param('action')), 'author', saveProduct), uid));
  });

  app.post('/dishes/:id/:action{publish|unpublish}', async (c) => {
    const uid = c.get('user').sub;
    const d = await ownDish(c.req.param('id'), uid);
    return c.json(toDish(await moderate(d, authorEvent(c.req.param('action')), 'author', saveDish), uid));
  });

  async function adminEvent(c: Context, action: string): Promise<ModerationEvent<null>> {
    if (action === 'reject') {
      const { reason } = parse(RejectRequestSchema, await c.req.json().catch(() => null));
      return { type: 'reject', reason };
    }
    return action === 'approve' ? { type: 'approve' } : { type: 'hide' };
  }

  app.get('/admin/queue', async (c) => {
    const uid = c.get('user').sub;
    const { products, dishes } = await repo.listCatalog('pending');
    const items: ModerationQueueItem[] = [
      ...(await Promise.all(
        products.map(async (p): Promise<ModerationQueueItem> => {
          const twin = p.barcode
            ? (await repo.findByBarcode(p.barcode)).find((o) => o.id !== p.id && o.status === 'approved')
            : undefined;
          return {
            type: 'product',
            product: toProduct(p, uid),
            isRevision: false,
            kcalMismatch: hasKcalMismatch(p.per100g),
            photoUrl: null,
            duplicate: twin ? toProduct(twin, uid) : null,
          };
        }),
      )),
      ...dishes.map(
        (d): ModerationQueueItem => ({
          type: 'dish',
          dish: toDish(d, uid),
          isRevision: false,
          kcalMismatch: hasKcalMismatch(d.per100g),
        }),
      ),
    ];
    return c.json({ items });
  });

  app.get('/admin/published', async (c) => {
    const uid = c.get('user').sub;
    const { products, dishes } = await repo.listCatalog('approved');
    return c.json({
      products: products.map((p) => toProduct(p, uid)),
      dishes: dishes.map((d) => toDish(d, uid)),
    });
  });

  app.post('/admin/products/:id/:action{approve|reject|hide}', async (c) => {
    const uid = c.get('user').sub;
    const p = await repo.getProduct(parse(ProductIdSchema, c.req.param('id')));
    if (!p || p.source !== 'user') return fail('NOT_FOUND', 'Product not found');
    const event = await adminEvent(c, c.req.param('action'));
    return c.json(toProduct(await moderate(p, event, 'admin', saveProduct), uid));
  });

  app.post('/admin/dishes/:id/:action{approve|reject|hide}', async (c) => {
    const uid = c.get('user').sub;
    const d = await repo.getDish(parse(UlidSchema, c.req.param('id')));
    if (!d) return fail('NOT_FOUND', 'Dish not found');
    const event = await adminEvent(c, c.req.param('action'));
    return c.json(toDish(await moderate(d, event, 'admin', saveDish), uid));
  });

  /** Removes the caller's FoodLog data; the Only Tools account itself stays. Public items stay, unattributed. */
  app.delete('/me', async (c) => {
    const uid = c.get('user').sub;
    for (const p of await repo.listOwnProducts(uid)) {
      if (deletionMode(p.status) === 'delete') await repo.deleteProduct(p.id);
      else await repo.putProduct(withoutOwner(p));
    }
    for (const d of await repo.listOwnDishes(uid)) {
      if (deletionMode(d.status) === 'delete') await repo.deleteDish(d.id);
      else await repo.putDish(withoutOwner(d));
    }
    const link = await repo.getHealthLink(uid);
    if (link) await deps.health?.disconnect(link.token).catch(() => undefined);
    await repo.deleteUserData(uid);
    await deps.photos?.removeAll(uid);
    return c.body(null, 204);
  });

  return { app, answer };
}
