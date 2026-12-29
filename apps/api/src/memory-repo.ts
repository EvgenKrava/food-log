import type { AssistantMessage, BurnedDay, DiaryEntry, IsoDate, ItemType, Profile, WeightEntry } from '@foodlog/contracts';
import type { CatalogStatus, QuotaKind, Repository, ScanLimits, StoredActivity, StoredDish, StoredHealthLink, StoredPhoto, StoredProduct, StoredPushDevice } from './ports.ts';

/** In-memory Repository for tests and local development. */
export class MemoryRepository implements Repository {
  readonly products = new Map<string, StoredProduct>();
  readonly dishes = new Map<string, StoredDish>();

  async getDish(id: string) {
    return this.dishes.get(id) ?? null;
  }
  async putDish(d: StoredDish) {
    this.dishes.set(d.id, d);
  }
  async deleteDish(id: string) {
    this.dishes.delete(id);
  }
  async listOwnDishes(ownerId: string) {
    return [...this.dishes.values()]
      .filter((d) => d.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  readonly entries = new Map<string, { entry: DiaryEntry; expiresAt: number | undefined }>();
  readonly profiles = new Map<string, Profile>();
  readonly weights = new Map<string, { entry: WeightEntry; expiresAt: number | undefined }>();
  readonly scanCounts = new Map<string, number>();
  readonly photos = new Map<string, StoredPhoto>();

  private photoKey = (uid: string, type: ItemType, itemId: string) => `${uid}#${type}#${itemId}`;
  async listPhotos(uid: string) {
    return [...this.photos.entries()].filter(([k]) => k.startsWith(`${uid}#`)).map(([, p]) => p);
  }
  async getPhoto(uid: string, type: ItemType, itemId: string) {
    return this.photos.get(this.photoKey(uid, type, itemId)) ?? null;
  }
  async putPhoto(uid: string, photo: StoredPhoto) {
    this.photos.set(this.photoKey(uid, photo.type, photo.itemId), photo);
  }
  async deletePhoto(uid: string, type: ItemType, itemId: string) {
    this.photos.delete(this.photoKey(uid, type, itemId));
  }

  async getProduct(id: string) {
    return this.products.get(id) ?? null;
  }
  async putProduct(p: StoredProduct) {
    this.products.set(p.id, p);
  }
  async deleteProduct(id: string) {
    this.products.delete(id);
  }
  async listOwnProducts(ownerId: string) {
    return [...this.products.values()]
      .filter((p) => p.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async findByBarcode(barcode: string) {
    return [...this.products.values()].filter((p) => p.barcode === barcode);
  }

  async listEntries(uid: string, from: IsoDate, to: IsoDate) {
    return [...this.entries.entries()]
      .filter(([k, v]) => k.startsWith(`${uid}#`) && v.entry.date >= from && v.entry.date <= to)
      .map(([, v]) => v.entry);
  }
  async getEntry(uid: string, date: IsoDate, id: string) {
    const e = this.entries.get(`${uid}#${id}`)?.entry;
    return e && e.date === date ? e : null;
  }
  async putEntry(uid: string, entry: DiaryEntry, expiresAt: number | undefined) {
    this.entries.set(`${uid}#${entry.id}`, { entry, expiresAt });
  }
  async deleteEntry(uid: string, _date: IsoDate, id: string) {
    this.entries.delete(`${uid}#${id}`);
  }

  async getProfile(uid: string) {
    return this.profiles.get(uid) ?? null;
  }
  async putProfile(uid: string, profile: Profile) {
    this.profiles.set(uid, profile);
  }

  async listWeights(uid: string, from: IsoDate, to: IsoDate) {
    return [...this.weights.entries()]
      .filter(([k, v]) => k.startsWith(`${uid}#`) && v.entry.date >= from && v.entry.date <= to)
      .map(([, v]) => v.entry)
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  async latestWeight(uid: string) {
    const all = await this.listWeights(uid, '0000-01-01', '9999-12-31');
    return all.at(-1) ?? null;
  }
  async putWeight(uid: string, entry: WeightEntry, expiresAt: number | undefined) {
    this.weights.set(`${uid}#${entry.date}`, { entry, expiresAt });
  }
  async deleteWeight(uid: string, date: IsoDate) {
    this.weights.delete(`${uid}#${date}`);
  }

  readonly pushDevices = new Map<string, { device: StoredPushDevice; expiresAt: number }>();
  async putPushDevice(device: StoredPushDevice, expiresAt: number) {
    this.pushDevices.set(`${device.uid}#${device.endpoint}`, { device, expiresAt });
  }
  async deletePushDevice(uid: string, endpoint: string) {
    this.pushDevices.delete(`${uid}#${endpoint}`);
  }
  async listPushDevices(now: number) {
    return [...this.pushDevices.values()].filter((d) => d.expiresAt > now).map((d) => d.device);
  }

  readonly activity = new Map<string, StoredActivity>();
  readonly burned = new Map<string, { day: BurnedDay; expiresAt: number | undefined }>();

  async getActivity(uid: string) {
    return this.activity.get(uid) ?? null;
  }
  async putActivity(uid: string, activity: StoredActivity) {
    this.activity.set(uid, activity);
  }
  async getBurned(uid: string, date: IsoDate) {
    return this.burned.get(`${uid}#${date}`)?.day ?? null;
  }
  async listBurned(uid: string, from: IsoDate, to: IsoDate) {
    return [...this.burned.entries()]
      .filter(([k, v]) => k.startsWith(`${uid}#`) && v.day.date >= from && v.day.date <= to)
      .map(([, v]) => v.day)
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  async putBurned(uid: string, day: BurnedDay, expiresAt: number | undefined) {
    this.burned.set(`${uid}#${day.date}`, { day, expiresAt });
  }
  async deleteBurned(uid: string, date: IsoDate) {
    this.burned.delete(`${uid}#${date}`);
  }

  readonly health = new Map<string, StoredHealthLink>();
  async getHealthLink(uid: string) {
    return this.health.get(uid) ?? null;
  }
  async putHealthLink(uid: string, link: StoredHealthLink) {
    this.health.set(uid, link);
  }
  async deleteHealthLink(uid: string) {
    this.health.delete(uid);
  }

  async deleteUserData(uid: string) {
    for (const map of [this.entries, this.weights, this.photos, this.burned, this.pushDevices, this.chat]) {
      for (const k of [...map.keys()]) if (k.startsWith(`${uid}#`)) map.delete(k);
    }
    this.profiles.delete(uid);
    this.activity.delete(uid);
    this.health.delete(uid);
  }

  readonly chat = new Map<string, { message: AssistantMessage; expiresAt: number }>();
  async listChat(uid: string, limit: number) {
    return [...this.chat.entries()]
      .filter(([k]) => k.startsWith(`${uid}#`))
      .map(([, v]) => v.message)
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(-limit);
  }
  async putChat(uid: string, message: AssistantMessage, expiresAt: number) {
    this.chat.set(`${uid}#${message.id}`, { message, expiresAt });
  }
  async clearChat(uid: string) {
    for (const k of [...this.chat.keys()]) if (k.startsWith(`${uid}#`)) this.chat.delete(k);
  }

  async consumeScanQuota(uid: string, day: IsoDate, limits: ScanLimits, _expiresAt: number, kind: QuotaKind = 'scan') {
    const userKey = `${kind}#${day}#${uid}`;
    const globalKey = `${kind}#${day}#GLOBAL`;
    const user = this.scanCounts.get(userKey) ?? 0;
    const all = this.scanCounts.get(globalKey) ?? 0;
    if (user >= limits.perUser || all >= limits.global) return false;
    this.scanCounts.set(userKey, user + 1);
    this.scanCounts.set(globalKey, all + 1);
    return true;
  }

  async listCatalog(status: CatalogStatus) {
    const byChange = (a: { updatedAt: string }, b: { updatedAt: string }) => a.updatedAt.localeCompare(b.updatedAt);
    return {
      products: [...this.products.values()]
        .filter((p) => p.status === status && p.source === 'user')
        .sort(byChange),
      dishes: [...this.dishes.values()].filter((d) => d.status === status).sort(byChange),
    };
  }
}
