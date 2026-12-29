import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { activeLocale, tr } from './i18n';

// Set when the person switched reminders off here. The browser permission stays granted, so
// without it the refresh on the next visit would quietly switch them back on.
const OFF_KEY = 'foodlog.pushOff';

/** `needs_install`: an iPhone browser tab, where push works only from the Home Screen app. */
export type PushState = 'on' | 'off' | 'blocked' | 'needs_install' | 'unsupported';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

async function pushState(): Promise<PushState> {
  if (!supported()) return isIOS() ? 'needs_install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission === 'default') return 'off';
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ? 'on' : 'off';
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
}

/** Subscribes this browser if it is not yet, and tells the server its language and time zone. */
async function register(): Promise<void> {
  const { pushManager } = await navigator.serviceWorker.ready;
  const existing = await pushManager.getSubscription();
  const subscription =
    existing ??
    (await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes((await api.pushKey()).publicKey),
    }));
  const { endpoint, keys } = subscription.toJSON();
  try {
    if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('Incomplete push subscription');
    await api.savePush({
      endpoint,
      keys: { p256dh: keys.p256dh, auth: keys.auth },
      locale: activeLocale(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  } catch (err) {
    // Unknown to the server, it would look switched on here and never receive anything.
    if (!existing) await subscription.unsubscribe();
    throw err;
  }
}

/** Once per launch: keeps the server's copy alive and its language and time zone current. */
export async function refreshPush(): Promise<void> {
  if (!supported() || Notification.permission !== 'granted' || localStorage.getItem(OFF_KEY)) return;
  await register();
}

// Must start in the click itself: iOS shows the permission prompt only then.
async function turnOn(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') return;
  await register();
  localStorage.removeItem(OFF_KEY);
  // A first notification right away shows that the phone itself lets FoodLog through.
  const registration = await navigator.serviceWorker.ready;
  await registration.showNotification('FoodLog', { body: tr('Нагадування увімкнено.'), icon: '/icon-192.png' });
}

export async function turnOffPush(): Promise<void> {
  if (!supported()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  // The server first: if that fails, the switch stays on and can be tried again.
  await api.deletePush(subscription.endpoint);
  localStorage.setItem(OFF_KEY, '1');
  await subscription.unsubscribe();
}

/** Reminders on this device: whether they are on, and switching them. */
export function usePush() {
  const [state, setState] = useState<PushState>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => void pushState().then(setState), []);

  const toggle = useCallback((on: boolean) => {
    setBusy(true);
    setFailed(false);
    (on ? turnOn() : turnOffPush())
      .catch(() => setFailed(true))
      .then(pushState)
      .then(setState)
      .finally(() => setBusy(false));
  }, []);
  return { state, busy, failed, toggle };
}
