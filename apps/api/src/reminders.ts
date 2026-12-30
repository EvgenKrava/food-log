import type { Meal, PushMessage } from '@foodlog/contracts';
import { isWeightHour, localToday, reminderMeal, weightReminder, type WeightReminder } from '@foodlog/domain';
import type { PushSender, Repository, StoredPushDevice } from './ports.ts';

type ReminderMeal = Exclude<Meal, 'snack'>;

const COPY: Record<StoredPushDevice['locale'], { title: string; body: Record<ReminderMeal, string> }> = {
  uk: {
    title: 'Уже поїли?',
    body: {
      breakfast: 'Не забудьте записати сніданок.',
      lunch: 'Не забудьте записати обід.',
      dinner: 'Не забудьте записати вечерю.',
    },
  },
  en: {
    title: 'Eaten yet?',
    body: {
      breakfast: 'Don’t forget to log your breakfast.',
      lunch: 'Don’t forget to log your lunch.',
      dinner: 'Don’t forget to log your dinner.',
    },
  },
  ru: {
    title: 'Уже поели?',
    body: {
      breakfast: 'Не забудьте записать завтрак.',
      lunch: 'Не забудьте записать обед.',
      dinner: 'Не забудьте записать ужин.',
    },
  },
};

export function reminderMessage(meal: ReminderMeal, locale: StoredPushDevice['locale']): PushMessage {
  return { title: COPY[locale].title, body: COPY[locale].body[meal], url: `/add?meal=${meal}` };
}

const WEIGHT_COPY: Record<StoredPushDevice['locale'], { title: string; body: Record<WeightReminder, string> }> = {
  uk: {
    title: 'Час зважитися',
    body: { days: 'Ви не записували вагу вже 3 дні.', week: 'Ви не записували вагу вже тиждень або довше.' },
  },
  en: {
    title: 'Time to weigh in',
    body: { days: 'You haven’t logged your weight for 3 days.', week: 'You haven’t logged your weight for a week or more.' },
  },
  ru: {
    title: 'Пора взвеситься',
    body: { days: 'Вы не записывали вес уже 3 дня.', week: 'Вы не записывали вес уже неделю или дольше.' },
  },
};

export function weightMessage(kind: WeightReminder, locale: StoredPushDevice['locale']): PushMessage {
  return { title: WEIGHT_COPY[locale].title, body: WEIGHT_COPY[locale].body[kind], url: '/stats' };
}

export type ReminderDeps = {
  repo: Pick<Repository, 'listPushDevices' | 'deletePushDevice' | 'latestWeight' | 'listEntries'>;
  sender: PushSender;
  now: Date;
};

const BATCH = 20;

/** Runs every hour; each device gets its reminders by its own clock. One bad device never stops the rest. */
export async function runReminders({ repo, sender, now }: ReminderDeps) {
  // One browser signed in to two accounts in turn has two rows with the same endpoint: the latest wins.
  const byEndpoint = new Map<string, StoredPushDevice>();
  for (const d of await repo.listPushDevices(Math.floor(now.getTime() / 1000))) {
    const seen = byEndpoint.get(d.endpoint);
    if (!seen || seen.updatedAt < d.updatedAt) byEndpoint.set(d.endpoint, d);
  }
  const counts = { sent: 0, gone: 0, failed: 0 };
  const push = async (d: StoredPushDevice, message: PushMessage) => {
    const result = await sender.send(d, message);
    if (result === 'gone') await repo.deletePushDevice(d.uid, d.endpoint);
    counts[result] += 1;
    return result;
  };
  /** The meal of this hour, unless something is already logged for it today. */
  const mealDue = async (d: StoredPushDevice): Promise<ReminderMeal | null> => {
    const meal = reminderMeal(now, d.timeZone);
    if (!meal || meal === 'snack') return null;
    const today = localToday(now, d.timeZone);
    const entries = await repo.listEntries(d.uid, today, today);
    return entries.some((e) => e.meal === meal) ? null : meal;
  };
  const remind = async (d: StoredPushDevice) => {
    try {
      const meal = await mealDue(d);
      if (meal && (await push(d, reminderMessage(meal, d.locale))) === 'gone') return;
      if (!isWeightHour(now, d.timeZone)) return;
      const weight = weightReminder(now, d.timeZone, (await repo.latestWeight(d.uid))?.date ?? null);
      if (weight) await push(d, weightMessage(weight, d.locale));
    } catch (err) {
      counts.failed += 1;
      console.error('reminder failed', err instanceof Error ? err.message : err);
    }
  };
  const devices = [...byEndpoint.values()];
  for (let i = 0; i < devices.length; i += BATCH) await Promise.all(devices.slice(i, i + BATCH).map(remind));
  console.log('reminders', JSON.stringify(counts));
  return counts;
}
