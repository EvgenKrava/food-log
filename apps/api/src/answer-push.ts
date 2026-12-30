import type { StoredRun } from '@onlytools/ai-chat/server';
import type { PushSender, Repository, StoredPushDevice } from './ports.ts';

const TITLE: Record<StoredPushDevice['locale'], string> = {
  uk: 'Помічник відповів',
  en: 'The assistant has answered',
  ru: 'Помощник ответил',
};
const BODY_MAX = 140;

type Deps = { repo: Pick<Repository, 'listPushDevices' | 'deletePushDevice'>; sender: PushSender; now: Date };

/** Tells a person who has left the chat that the answer is there, on every device with notifications on. */
export async function announceAnswer({ repo, sender, now }: Deps, run: Pick<StoredRun, 'owner' | 'text'>): Promise<void> {
  const text = run.text.replace(/\s+/g, ' ').trim();
  const body = text.length > BODY_MAX ? `${text.slice(0, BODY_MAX - 1).trimEnd()}…` : text;
  const devices = await repo.listPushDevices(Math.floor(now.getTime() / 1000));
  await Promise.all(
    devices
      .filter((d) => d.uid === run.owner)
      .map(async (d) => {
        try {
          const result = await sender.send(d, { title: TITLE[d.locale], body, url: '/chat' });
          if (result === 'gone') await repo.deletePushDevice(d.uid, d.endpoint);
        } catch (err) {
          console.error('answer push failed', err instanceof Error ? err.message : err);
        }
      }),
  );
}
