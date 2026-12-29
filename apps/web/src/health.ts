import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { config } from './config';
import { localDate } from './format';

const SCOPE = 'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly';
// localStorage, because iOS opens the installed app with a fresh sessionStorage after the trip to Google.
const STATE_KEY = 'foodlog.healthState';

export const healthRedirectUri = () => `${config.appUrl}/health`;

/** Sends the browser to Google to allow reading activity; Google sends it back to /health. */
export function startGoogleHealth(clientId: string) {
  const state = crypto.randomUUID();
  localStorage.setItem(STATE_KEY, state);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: healthRedirectUri(),
    response_type: 'code',
    scope: SCOPE,
    // offline + consent: Google hands out a refresh token only then.
    access_type: 'offline',
    prompt: 'consent',
    state,
  }).toString();
  window.location.assign(url);
}

/** True once, for the answer to the request this browser itself started. */
export function takeHealthState(state: string | null): boolean {
  const expected = localStorage.getItem(STATE_KEY);
  localStorage.removeItem(STATE_KEY);
  return !!state && state === expected;
}

/** Pulls fresh burned calories when the app opens or comes back to the front. Quiet: the manual number still works. */
export function useHealthSync(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const sync = () => {
      if (document.visibilityState !== 'visible') return;
      api
        .syncHealth(localDate())
        .then((r) => {
          if (r.changed > 0) {
            void qc.invalidateQueries({ queryKey: ['day'] });
            void qc.invalidateQueries({ queryKey: ['activity'] });
          }
          if (r.state !== 'off') void qc.invalidateQueries({ queryKey: ['health'] });
        })
        .catch(() => undefined);
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [enabled, qc]);
}
