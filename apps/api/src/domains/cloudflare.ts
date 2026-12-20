import type { Env } from '../env.js';

export interface CustomHostname {
  id: string;
  hostname: string;
  status: string;
  sslStatus: string;
}

export type CloudflareResult<T> =
  { ok: true; value: T } | { ok: false; error: 'provider_error' | 'not_found' };

export interface CloudflareClient {
  create(hostname: string): Promise<CloudflareResult<CustomHostname>>;
  get(id: string): Promise<CloudflareResult<CustomHostname>>;
  patch(id: string): Promise<CloudflareResult<CustomHostname>>;
  delete(id: string): Promise<CloudflareResult<null>>;
  list(hostname?: string): Promise<CloudflareResult<CustomHostname[]>>;
  getFallbackOrigin(): Promise<CloudflareResult<string>>;
}

type CloudflareEnv = Pick<
  Env,
  'CLOUDFLARE_API_TOKEN' | 'CLOUDFLARE_ZONE_ID' | 'CLOUDFLARE_API_URL'
>;
type Raw = { id?: unknown; hostname?: unknown; status?: unknown; ssl?: { status?: unknown } };

const TIMEOUT_MS = 10_000;
const SSL = { method: 'http', type: 'dv' };

const toHostname = (r: Raw): CustomHostname => {
  if (typeof r?.id !== 'string' || typeof r.hostname !== 'string' || typeof r.status !== 'string') {
    throw new Error('malformed hostname');
  }
  return {
    id: r.id,
    hostname: r.hostname,
    status: r.status,
    sslStatus: typeof r.ssl?.status === 'string' ? r.ssl.status : '',
  };
};

// Null when unconfigured (D612).
export function createCloudflareClient(deps: {
  env: CloudflareEnv;
  fetch?: typeof fetch;
}): CloudflareClient | null {
  const { env } = deps;
  if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ZONE_ID) return null;
  const doFetch = deps.fetch ?? fetch;
  const base = `${env.CLOUDFLARE_API_URL.replace(/\/+$/, '')}/zones/${encodeURIComponent(env.CLOUDFLARE_ZONE_ID)}/custom_hostnames`;

  // Never retries; any failure is a provider_error.
  async function call<T>(
    path: string,
    method: string,
    body: unknown,
    map: (result: never) => T,
  ): Promise<CloudflareResult<T>> {
    try {
      const res = await doFetch(`${base}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: 'manual',
      });
      if (res.status === 404) return { ok: false, error: 'not_found' };
      if (!res.ok) return { ok: false, error: 'provider_error' };
      const json = (await res.json()) as { success?: unknown; result?: unknown };
      if (json.success !== true) return { ok: false, error: 'provider_error' };
      return { ok: true, value: map(json.result as never) };
    } catch {
      return { ok: false, error: 'provider_error' };
    }
  }

  return {
    create: (hostname) => call('', 'POST', { hostname, ssl: SSL }, toHostname),
    get: (id) => call(`/${encodeURIComponent(id)}`, 'GET', undefined, toHostname),
    patch: (id) => call(`/${encodeURIComponent(id)}`, 'PATCH', { ssl: SSL }, toHostname),
    delete: (id) => call(`/${encodeURIComponent(id)}`, 'DELETE', undefined, () => null),
    list: (hostname) =>
      call(
        hostname ? `?hostname=${encodeURIComponent(hostname)}` : '',
        'GET',
        undefined,
        (r: Raw[]) => r.map(toHostname),
      ),
    getFallbackOrigin: () =>
      call('/fallback_origin', 'GET', undefined, (r: { origin?: unknown }) => {
        if (typeof r?.origin !== 'string') throw new Error('malformed fallback origin');
        return r.origin;
      }),
  };
}
