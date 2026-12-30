import { tr } from './i18n';
import type {
  BurnedDay,
  AssistantAskResponse,
  AssistantMessagesResponse,
  AssistantRequest,
  AssistantRunResponse,
  WeightNoteRequest,
  ActivityResponse,
  HealthStatus,
  HealthSyncResponse,
  CatalogItem,
  CreateDiaryEntryRequest,
  CreateProductRequest,
  ModerationQueueResponse,
  ScanImageRequest,
  LogPlateRequest,
  LogPlateResponse,
  PlateScanRequest,
  PlateScanResponse,
  ScanResponse,
  DiaryDay,
  DiaryEntry,
  CreateDishRequest,
  Dish,
  UpdateDishRequest,
  UpdateProductRequest,
  Product,
  ProfileResponse,
  PutProfileRequest,
  StatsResponse,
  UpdateDiaryEntryRequest,
  WeightEntry,
  ItemType,
  PhotoResponse,
  PhotoUploadResponse,
  PushKeyResponse,
  PushSubscriptionRequest,
} from '@foodlog/contracts';
import { photoToJpegBlob } from './photo';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type TokenSource = { token: () => Promise<string | null>; onUnauthorized: () => void };
let tokens: TokenSource = { token: async () => null, onUnauthorized: () => undefined };
export const setTokenSource = (t: TokenSource) => {
  tokens = t;
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await tokens.token();
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (res.status === 401) tokens.onUnauthorized();
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string; details?: unknown } } | null;
  if (!res.ok) {
    throw new ApiError(res.status, data?.error?.code ?? 'INTERNAL', data?.error?.message ?? tr('Помилка сервера'), data?.error?.details);
  }
  return data as T;
}

export type CatalogKind = 'products' | 'dishes';

export type Me = {
  email: string;
  hasAccess: boolean;
  isAdmin: boolean;
  plan: 'free' | 'plus';
  /** null = unlimited */
  limits: { labelScansPerDay: number | null; historyDays: number | null };
  upgradeUrl: string;
  /** false while payments are paused: no Plus offers. */
  paymentsEnabled: boolean;
};

export const api = {
  me: () => request<Me>('GET', '/me'),
  day: (date: string) => request<DiaryDay>('GET', `/diary/${date}`),
  addEntry: (date: string, body: CreateDiaryEntryRequest) =>
    request<DiaryEntry>('POST', `/diary/${date}/entries`, body),
  updateEntry: (date: string, id: string, body: UpdateDiaryEntryRequest) =>
    request<DiaryEntry>('PATCH', `/diary/${date}/entries/${id}`, body),
  deleteEntry: (date: string, id: string) => request<undefined>('DELETE', `/diary/${date}/entries/${id}`),
  search: (q: string) => request<{ items: CatalogItem[] }>('GET', `/search?q=${encodeURIComponent(q)}`),
  product: (id: string) => request<Product>('GET', `/products/${id}`),
  barcode: (ean: string) => request<Product>('GET', `/products/barcode/${ean}`),
  createProduct: (body: CreateProductRequest) => request<Product>('POST', '/products', body),
  updateProduct: (id: string, body: UpdateProductRequest) => request<Product>('PUT', `/products/${id}`, body),
  scanLabel: (body: ScanImageRequest) => request<ScanResponse>('POST', '/scans', body),
  scanPlate: (body: PlateScanRequest) => request<PlateScanResponse>('POST', '/plate-scans', body),
  logPlate: (date: string, body: LogPlateRequest) => request<LogPlateResponse>('POST', `/diary/${date}/plate`, body),
  deleteProduct: (id: string) => request<undefined>('DELETE', `/products/${id}`),
  myItems: () => request<{ products: Product[]; dishes: Dish[] }>('GET', '/me/items'),
  dish: (id: string) => request<Dish>('GET', `/dishes/${id}`),
  createDish: (body: CreateDishRequest) => request<Dish>('POST', '/dishes', body),
  updateDish: (id: string, body: UpdateDishRequest) => request<Dish>('PUT', `/dishes/${id}`, body),
  deleteDish: (id: string) => request<undefined>('DELETE', `/dishes/${id}`),
  setPublished: (kind: CatalogKind, id: string, publish: boolean) =>
    request<unknown>('POST', `/${kind}/${id}/${publish ? 'publish' : 'unpublish'}`),
  adminQueue: () => request<ModerationQueueResponse>('GET', '/admin/queue'),
  adminPublished: () => request<{ products: Product[]; dishes: Dish[] }>('GET', '/admin/published'),
  moderate: (kind: CatalogKind, id: string, action: 'approve' | 'reject' | 'hide', reason?: string) =>
    request<unknown>('POST', `/admin/${kind}/${id}/${action}`, reason === undefined ? undefined : { reason }),
  profile: () => request<ProfileResponse>('GET', '/profile'),
  putProfile: (body: PutProfileRequest) => request<unknown>('PUT', '/profile', body),
  putWeight: (date: string, kg: number, bodyFatPct?: number | null) => request<WeightEntry>('PUT', `/weight/${date}`, { kg, bodyFatPct }),
  weights: (from: string, to: string) =>
    request<{ entries: WeightEntry[] }>('GET', `/weight?from=${from}&to=${to}`),
  stats: (from: string, to: string) => request<StatsResponse>('GET', `/stats?from=${from}&to=${to}`),
  activity: (from: string, to: string) => request<ActivityResponse>('GET', `/activity?from=${from}&to=${to}`),
  putMoveGoal: (goalKcal: number) => request<{ goalKcal: number }>('PUT', '/activity/goal', { goalKcal }),
  putBurned: (date: string, kcal: number) => request<BurnedDay>('PUT', `/burned/${date}`, { kcal }),
  deleteBurned: (date: string) => request<undefined>('DELETE', `/burned/${date}`),
  health: () => request<HealthStatus>('GET', '/health'),
  connectHealth: (code: string, redirectUri: string) => request<undefined>('PUT', '/health/google', { code, redirectUri }),
  disconnectHealth: () => request<undefined>('DELETE', '/health/google'),
  syncHealth: (today: string) => request<HealthSyncResponse>('POST', '/health/sync', { today }),
  pushKey: () => request<PushKeyResponse>('GET', '/push'),
  savePush: (body: PushSubscriptionRequest) => request<undefined>('PUT', '/push', body),
  deletePush: (endpoint: string) => request<undefined>('DELETE', '/push', { endpoint }),
  chat: () => request<AssistantMessagesResponse>('GET', '/assistant/messages'),
  askAssistant: (body: AssistantRequest) => request<AssistantAskResponse>('POST', '/assistant/messages', body),
  assistantRun: () => request<AssistantRunResponse>('GET', '/assistant/run'),
  stopAssistant: () => request<undefined>('POST', '/assistant/run/stop'),
  retryAssistant: () => request<AssistantRunResponse>('POST', '/assistant/run/retry'),
  weightNote: (body: WeightNoteRequest) => request<AssistantMessagesResponse>('POST', '/assistant/weight', body),
  clearChat: () => request<undefined>('DELETE', '/assistant/messages'),
  deleteMyData: () => request<undefined>('DELETE', '/me'),
  /** Shrinks the photo, uploads it straight to storage, then attaches it to the item. */
  setPhoto: async (type: ItemType, id: string, file: File): Promise<PhotoResponse> => {
    const [blob, upload] = await Promise.all([
      photoToJpegBlob(file),
      request<PhotoUploadResponse>('POST', '/photos/uploads'),
    ]);
    const form = new FormData();
    for (const [k, v] of Object.entries(upload.fields)) form.append(k, v);
    form.append('file', blob, 'photo.jpg');
    const res = await fetch(upload.url, { method: 'POST', body: form });
    if (!res.ok) throw new ApiError(res.status, 'UPSTREAM_UNAVAILABLE', tr('Не вдалося завантажити фото'));
    return request<PhotoResponse>('PUT', `/photos/${type}/${encodeURIComponent(id)}`, { key: upload.key });
  },
  removePhoto: (type: ItemType, id: string) => request<undefined>('DELETE', `/photos/${type}/${encodeURIComponent(id)}`),
};
