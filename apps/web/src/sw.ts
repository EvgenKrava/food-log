/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import type { PushMessage } from '@foodlog/contracts';

declare const self: ServiceWorkerGlobalScope;

// Offline shell: the same behaviour the generated worker had, plus the push handlers below.
void self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//, /^\/callback/] }));

self.addEventListener('push', (event) => {
  // Every push must show something, or the browser shows its own notice and may revoke the permission.
  let message: Partial<PushMessage> = {};
  try {
    message = (event.data?.json() ?? {}) as Partial<PushMessage>;
  } catch {
    /* unreadable payload: the plain notification below still shows */
  }
  event.waitUntil(
    self.registration.showNotification(message.title ?? 'FoodLog', {
      ...(message.body ? { body: message.body } : {}),
      icon: '/icon-192.png',
      data: { url: message.url ?? '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | null)?.url ?? '/';
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window' });
      if (!open) return void (await self.clients.openWindow(url));
      await open.navigate(url);
      await open.focus();
    })(),
  );
});
