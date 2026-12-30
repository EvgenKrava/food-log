import type {
  AssistantMessage,
  BurnedDay,
  LabelReading,
  PlateLanguage,
  PlateReading,
  DiaryEntry,
  IsoDate,
  ModerationStatus,
  Nutrients,
  Profile,
  ItemType,
  PhotoUploadResponse,
  ProductSource,
  PushMessage,
  PushSubscriptionRequest,
  WeightEntry,
} from '@foodlog/contracts';

export type StoredProduct = {
  id: string;
  name: string;
  brand?: string;
  barcode?: string;
  servingSizeG?: number;
  per100g: Nutrients;
  source: ProductSource;
  ownerId?: string;
  status: ModerationStatus;
  rejectReason?: string;
  createdAt: string;
  updatedAt: string;
};

export type StoredDish = {
  id: string;
  ownerId?: string;
  name: string;
  ingredients: { productId: string; grams: number; name: string; per100g: Nutrients }[];
  cookedWeightG?: number;
  totals: Nutrients;
  weightG: number;
  per100g: Nutrients;
  status: ModerationStatus;
  rejectReason?: string;
  createdAt: string;
  updatedAt: string;
};

/** One person's own photo of a product or dish; lives under USER#<uid>, so deleting their data drops it. */
export type StoredPhoto = { type: ItemType; itemId: string; key: string; updatedAt: string };

/** Burned-calories settings of one person. */
export type StoredActivity = { goalKcal: number };
/** A person's link to Google Health; `token` is the sealed refresh token and never leaves the API. */
export type StoredHealthLink = {
  token: string;
  connectedAt: string;
  syncedAt?: string;
  expired?: boolean;
};

export type HealthDay = { date: IsoDate; kcal: number };

/** Google took the access back, or the person did: they have to connect again. */
export class HealthAccessLost extends Error {
  constructor() {
    super('health access lost');
  }
}

/** Where active calories come from (Google Health in production). Tokens cross this port only sealed. */
export interface HealthSource {
  clientId(): Promise<string>;
  /** Trades the sign-in code for a sealed refresh token. Throws HealthAccessLost when Google refuses the code. */
  connect(code: string, redirectUri: string): Promise<string>;
  /** Active kilocalories per calendar day in [from, toExclusive). Throws HealthAccessLost when the access is gone. */
  daily(token: string, from: IsoDate, toExclusive: IsoDate): Promise<HealthDay[]>;
  /** Tells Google to forget the access; best effort. */
  disconnect(token: string): Promise<void>;
}

/** A phone or browser that asked for meal reminders; lives under USER#<uid>. */
export type StoredPushDevice = PushSubscriptionRequest & { uid: string; updatedAt: string };

/** Delivers one notification; 'gone' means the browser dropped the subscription for good. */
export interface PushSender {
  send(device: StoredPushDevice, message: PushMessage): Promise<'sent' | 'gone'>;
}

export interface Repository {
  getDish(id: string): Promise<StoredDish | null>;
  putDish(dish: StoredDish): Promise<void>;
  deleteDish(id: string): Promise<void>;
  listOwnDishes(ownerId: string): Promise<StoredDish[]>;

  getProduct(id: string): Promise<StoredProduct | null>;
  putProduct(product: StoredProduct): Promise<void>;
  deleteProduct(id: string): Promise<void>;
  listOwnProducts(ownerId: string): Promise<StoredProduct[]>;
  findByBarcode(barcode: string): Promise<StoredProduct[]>;

  /** User-made products and dishes in a shared-catalog status, oldest change first. */
  listCatalog(status: CatalogStatus): Promise<{ products: StoredProduct[]; dishes: StoredDish[] }>;

  listEntries(uid: string, from: IsoDate, to: IsoDate): Promise<DiaryEntry[]>;
  getEntry(uid: string, date: IsoDate, id: string): Promise<DiaryEntry | null>;
  putEntry(uid: string, entry: DiaryEntry, expiresAt: number | undefined): Promise<void>;
  deleteEntry(uid: string, date: IsoDate, id: string): Promise<void>;

  getProfile(uid: string): Promise<Profile | null>;
  putProfile(uid: string, profile: Profile): Promise<void>;

  listWeights(uid: string, from: IsoDate, to: IsoDate): Promise<WeightEntry[]>;
  latestWeight(uid: string): Promise<WeightEntry | null>;
  putWeight(uid: string, entry: WeightEntry, expiresAt: number | undefined): Promise<void>;
  deleteWeight(uid: string, date: IsoDate): Promise<void>;

  listPhotos(uid: string): Promise<StoredPhoto[]>;
  getPhoto(uid: string, type: ItemType, itemId: string): Promise<StoredPhoto | null>;
  putPhoto(uid: string, photo: StoredPhoto): Promise<void>;
  deletePhoto(uid: string, type: ItemType, itemId: string): Promise<void>;

  getActivity(uid: string): Promise<StoredActivity | null>;
  putActivity(uid: string, activity: StoredActivity): Promise<void>;
  getBurned(uid: string, date: IsoDate): Promise<BurnedDay | null>;
  listBurned(uid: string, from: IsoDate, to: IsoDate): Promise<BurnedDay[]>;
  putBurned(uid: string, day: BurnedDay, expiresAt: number | undefined): Promise<void>;
  deleteBurned(uid: string, date: IsoDate): Promise<void>;

  getHealthLink(uid: string): Promise<StoredHealthLink | null>;
  putHealthLink(uid: string, link: StoredHealthLink): Promise<void>;
  deleteHealthLink(uid: string): Promise<void>;

  /** Adds the device, or refreshes it when the endpoint is already known. */
  putPushDevice(device: StoredPushDevice, expiresAt: number): Promise<void>;
  deletePushDevice(uid: string, endpoint: string): Promise<void>;
  /** Everyone's devices that have not expired by `now` (unix seconds). */
  listPushDevices(now: number): Promise<StoredPushDevice[]>;

  /** Removes every USER#<uid> item (diary, weight, profile, photo records, push devices). */
  deleteUserData(uid: string): Promise<void>;

  /**
   * Atomically counts one AI request against the caller's and the service's daily limits.
   * Returns false (and counts nothing) when either limit is already reached.
   */
  consumeScanQuota(
    uid: string,
    day: IsoDate,
    limits: ScanLimits,
    expiresAt: number,
    /** Assistant messages are counted apart from photo scans. */
    kind?: QuotaKind,
  ): Promise<boolean>;

  /** The latest `limit` messages with the assistant, oldest first. */
  listChat(uid: string, limit: number): Promise<AssistantMessage[]>;
  putChat(uid: string, message: AssistantMessage, expiresAt: number): Promise<void>;
  clearChat(uid: string): Promise<void>;
}

export type QuotaKind = 'scan' | 'chat';

/** Statuses the shared-catalog index tracks: the moderation queue and the public catalog. */
export type CatalogStatus = 'pending' | 'approved';

export type ScanLimits = { perUser: number; global: number };

export type LabelImage = { data: string; mediaType: 'image/jpeg' | 'image/webp' };

/** Reads a nutrition label photo; returns what is printed, unconverted. */
export interface LabelReader {
  read(image: LabelImage): Promise<LabelReading>;
}

/** Names the foods on a plate or table photo and estimates each portion and its per-100 g values. */
export interface PlateReader {
  read(image: LabelImage, hints: PlateHints): Promise<PlateReading>;
}

/** The person's own note about the food, and the language the food names come back in. */
export type PlateHints = { note?: string; language: PlateLanguage };

export type ChatBlock =
  | { type: 'text'; text: string }
  | { type: 'call'; id: string; name: string; input: unknown }
  | { type: 'result'; id: string; text: string; isError: boolean };
export type ChatMessage = { role: 'user' | 'assistant'; content: ChatBlock[] };
export type ChatTool = { name: string; description: string; schema: Record<string, unknown> };
export type ChatRequest = {
  system: string;
  messages: ChatMessage[];
  tools: readonly ChatTool[];
  maxTokens: number;
  signal: AbortSignal;
  /** Receives the whole text so far while it is being written. */
  onText?: (text: string) => void;
};

/** A language model that can call tools; returns its text and calls for one turn. */
export interface ChatModel {
  reply(request: ChatRequest): Promise<ChatBlock[]>;
}

/** A product as Open Food Facts describes it, already validated and converted to per 100 g. */
export type OffProduct = {
  barcode: string;
  name: string;
  brand?: string;
  servingSizeG?: number;
  per100g: Nutrients;
};

export interface FoodFacts {
  search(query: string): Promise<OffProduct[]>;
  byBarcode(barcode: string): Promise<OffProduct | null>;
}

/** Where item photos live (S3 in production). Keys are `photos/<uid>/<ulid>.jpg` once attached. */
export interface PhotoStore {
  /** A presigned upload for `uploads/<uid>/<id>.jpg`; unattached uploads expire on their own. */
  presignUpload(uid: string, id: string): Promise<PhotoUploadResponse>;
  /**
   * Moves an upload to its permanent key and returns that key.
   * Throws DomainError NOT_FOUND when nothing was uploaded under `uploadKey`.
   */
  attach(uploadKey: string, uid: string, id: string): Promise<string>;
  remove(key: string): Promise<void>;
  /** Deletes every photo and pending upload of one person. */
  removeAll(uid: string): Promise<void>;
  /** The URL the browser shows the photo from. */
  url(key: string): string;
}

export type Clock = () => Date;
