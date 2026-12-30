import { onNavigate } from './router';

/** Screens that only show data, so a reload there loses nothing. */
const CALM = new Set(['/', '/stats', '/catalog']);

/** No sheet is open and nothing is typed in. */
export const canReload = (path: string, doc: Pick<Document, 'querySelector' | 'querySelectorAll'>): boolean =>
  CALM.has(path) &&
  !doc.querySelector('.fl-sheet') &&
  ![...doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].some((i) => i.value !== '');

/**
 * Puts a new release on the screen. The new service worker takes over by itself, but the page it finds open keeps
 * running the old code, and an app installed on a phone can stay open for days. So: look for a release each time the
 * app comes to the front, and reload once the new worker is in charge and the reload loses nothing.
 */
export function keepFresh(): void {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let controlled = sw.controller !== null; // the very first worker brings no new code
  let pending = false;
  const tryReload = () => {
    if (!pending || !canReload(window.location.pathname, document)) return;
    pending = false;
    window.location.reload();
  };
  sw.addEventListener('controllerchange', () => {
    pending = controlled;
    controlled = true;
    tryReload();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    tryReload();
    void sw.getRegistration().then((r) => r?.update()).catch(() => undefined); // offline: next time
  });
  onNavigate(() => setTimeout(tryReload)); // after the new screen is drawn
}
