import type { Meal, PushMessage } from '@foodlog/contracts';
import { reminderMeal } from '@foodlog/domain';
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

export type ReminderDeps = {
  repo: Pick<Repository, 'listPushDevices' | 'deletePushDevice'>;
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
  const remind = async (d: StoredPushDevice) => {
    try {
      const meal = reminderMeal(now, d.timeZone);
      if (!meal || meal === 'snack') return;
      const result = await sender.send(d, reminderMessage(meal, d.locale));
      if (result === 'gone') await repo.deletePushDevice(d.uid, d.endpoint);
      counts[result] += 1;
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
