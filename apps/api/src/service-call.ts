import { ADMIN_GROUP } from './auth.ts';

/**
 * A call from another Only Tools service that acts for one signed-in person.
 *
 * It arrives as a direct Lambda invoke, so IAM is the only gate: only roles that are given
 * `lambda:InvokeFunction` on this function can send one (today the Assistant worker). The caller
 * names the person (`sub`) and passes that person's groups from the shared pool. FoodLog keeps its
 * own rules on top: only the routes below, never admin rights, never publishing to the catalog.
 */
export type ServiceCall = {
  kind: 'onlytools.service-call';
  v: 1;
  caller: string;
  sub: string;
  groups: string[];
  method: string;
  path: string;
  query?: Record<string, string>;
  body?: unknown;
};

export type ServiceResult = { status: number; body: unknown };

type Fetcher = { fetch: (req: Request, env: unknown) => Response | Promise<Response> };

const DATE = '\\d{4}-\\d{2}-\\d{2}';
const ULID = '[0-9A-HJKMNP-TV-Z]{26}';

export const SERVICE_ROUTES: { method: string; pattern: RegExp }[] = [
  { method: 'GET', pattern: new RegExp(`^/diary/${DATE}$`) },
  { method: 'POST', pattern: new RegExp(`^/diary/${DATE}/entries$`) },
  { method: 'PATCH', pattern: new RegExp(`^/diary/${DATE}/entries/${ULID}$`) },
  { method: 'DELETE', pattern: new RegExp(`^/diary/${DATE}/entries/${ULID}$`) },
  { method: 'GET', pattern: /^\/stats$/ },
  { method: 'GET', pattern: /^\/search$/ },
  { method: 'GET', pattern: /^\/recents$/ },
  { method: 'GET', pattern: /^\/profile$/ },
  { method: 'GET', pattern: /^\/weight$/ },
  { method: 'PUT', pattern: new RegExp(`^/weight/${DATE}$`) },
  { method: 'POST', pattern: /^\/products$/ },
  { method: 'DELETE', pattern: /^\/products\/[A-Za-z0-9_-]{1,64}$/ },
];

export const isServiceCall = (e: unknown): e is ServiceCall =>
  typeof e === 'object' &&
  e !== null &&
  (e as { kind?: unknown }).kind === 'onlytools.service-call';

export function allowed(call: ServiceCall): boolean {
  if (call.v !== 1 || typeof call.sub !== 'string' || !call.sub) return false;
  const method = String(call.method).toUpperCase();
  if (!SERVICE_ROUTES.some((r) => r.method === method && r.pattern.test(call.path))) return false;
  // Products made for a person stay private: publishing goes through the app itself.
  if (method === 'POST' && call.path === '/products') {
    const publish = (call.body as { publish?: unknown } | null | undefined)?.publish;
    if (publish !== false) return false;
  }
  return true;
}

/** Runs the call through the normal app with JWT-shaped claims, so every app rule still applies. */
export async function runServiceCall(app: Fetcher, call: ServiceCall): Promise<ServiceResult> {
  if (!allowed(call)) return { status: 403, body: { error: 'service_route_not_allowed' } };
  const groups = (Array.isArray(call.groups) ? call.groups.map(String) : []).filter(
    (g) => g !== ADMIN_GROUP,
  );
  const qs = new URLSearchParams(call.query ?? {}).toString();
  const method = String(call.method).toUpperCase();
  const req = new Request(`https://service.internal/api${call.path}${qs ? `?${qs}` : ''}`, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(call.body === undefined || method === 'GET' ? {} : { body: JSON.stringify(call.body) }),
  });
  const event = {
    requestContext: {
      authorizer: { jwt: { claims: { sub: call.sub, 'cognito:groups': `[${groups.join(' ')}]` } } },
    },
  };
  const res = await app.fetch(req, { event });
  const text = await res.text();
  return { status: res.status, body: parseBody(text) };
}

function parseBody(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
