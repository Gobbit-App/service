import type { Env } from '../env.js';

export interface GoogleClient {
  authorizeUrl(p: { state: string; nonce: string; challenge: string }): Promise<string>;
  exchangeCode(p: { code: string; verifier: string }): Promise<string>;
}

type GoogleEnv = Pick<
  Env,
  'API_URL' | 'GOOGLE_ISSUER_URL' | 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET'
>;
type Discovery = { authorization_endpoint: string; token_endpoint: string };

const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

export function createGoogleClient(deps: {
  env: GoogleEnv;
  fetch?: typeof fetch;
  now?: () => number;
}): GoogleClient {
  const { env } = deps;
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const redirectUri = `${env.API_URL}/auth/google/callback`;
  let cached: { at: number; value: Discovery } | undefined;

  async function discovery(): Promise<Discovery> {
    if (cached && now() - cached.at < DAY_MS) return cached.value;
    const url = `${env.GOOGLE_ISSUER_URL.replace(/\/+$/, '')}/.well-known/openid-configuration`;
    const res = await doFetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'manual' });
    if (!res.ok) throw new Error(`google discovery failed: ${res.status}`);
    const d = (await res.json()) as Partial<Discovery>;
    if (typeof d.authorization_endpoint !== 'string' || typeof d.token_endpoint !== 'string') {
      throw new Error('google discovery malformed');
    }
    const value = {
      authorization_endpoint: d.authorization_endpoint,
      token_endpoint: d.token_endpoint,
    };
    cached = { at: now(), value };
    return value;
  }

  return {
    async authorizeUrl({ state, nonce, challenge }) {
      const url = new URL((await discovery()).authorization_endpoint);
      url.search = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID ?? '',
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email',
        state,
        nonce,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
      }).toString();
      return url.toString();
    },

    async exchangeCode({ code, verifier }) {
      const { token_endpoint } = await discovery();
      const res = await doFetch(token_endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: env.GOOGLE_CLIENT_ID ?? '',
          client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
          code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: 'manual',
      });
      if (!res.ok) {
        const err = ((await res.json().catch(() => null)) as { error?: unknown } | null)?.error;
        const reason = typeof err === 'string' && /^[a-z_]{1,60}$/.test(err) ? ` ${err}` : '';
        throw new Error(`google token exchange failed: ${res.status}${reason}`);
      }
      const body = (await res.json()) as { id_token?: unknown };
      if (typeof body.id_token !== 'string') {
        throw new Error('google token response has no id_token');
      }
      return body.id_token;
    },
  };
}
