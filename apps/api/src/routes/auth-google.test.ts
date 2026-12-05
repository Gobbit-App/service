import { OpenAPIHono } from '@hono/zod-openapi';
import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../types';
import type { Services } from '../services';
import { GoogleSignInFailure } from '../services/auth.service';
import { registerGoogleAuthRoutes } from './auth-google';

const env = {
  API_URL: 'https://api.example',
  APP_URL: 'https://app.example',
  COOKIE_SECURE: true,
  COOKIE_DOMAIN: undefined,
  SESSION_TTL_DAYS: 30,
  CLIENT_IP_HEADER: undefined,
};

function build(auth: object) {
  const app = new OpenAPIHono<AppEnv>();
  app.use('*', async (c, next) => {
    c.set('requestId', 'req-1');
    await next();
  });
  registerGoogleAuthRoutes(app, { auth } as unknown as Services, env);
  return app;
}

describe('google auth routes', () => {
  it('start: 302 to Google with the attempt cookie', async () => {
    const app = build({
      startGoogle: async () => ({ url: 'https://g.example/auth', state: 's1' }),
    });
    const res = await app.request('/auth/google/start');
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('https://g.example/auth');
    expect(res.headers.get('Set-Cookie')).toContain('gobbit_google=s1');
  });

  it('start: off answers 303 to google_off', async () => {
    const app = build({
      startGoogle: async () => {
        throw new GoogleSignInFailure('off', 'google_off');
      },
    });
    const res = await app.request('/auth/google/start');
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('https://app.example/auth/error?reason=google_off');
  });

  it('callback: success sets the session and clears the attempt cookie', async () => {
    let seen: unknown;
    const app = build({
      finishGoogle: async (i: unknown) => {
        seen = i;
        return { token: 'tok', next: '/d/x', user: {}, created: false };
      },
    });
    const res = await app.request('/auth/google/callback?code=c&state=s', {
      headers: { Cookie: 'gobbit_google=s' },
    });
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('https://app.example/d/x');
    const cookies = res.headers.getSetCookie().join('\n');
    expect(cookies).toContain('gobbit_session=tok');
    expect(cookies).toMatch(/gobbit_google=;[^\n]*Max-Age=0/);
    expect(seen).toMatchObject({ cookieState: 's', state: 's', code: 'c' });
  });

  it('callback: failure redirects to the error reason and still clears the cookie', async () => {
    const app = build({
      finishGoogle: async () => {
        throw new GoogleSignInFailure('unverified', 'google_unverified');
      },
    });
    const res = await app.request('/auth/google/callback?code=c&state=s');
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(
      'https://app.example/auth/error?reason=google_unverified',
    );
    expect(res.headers.getSetCookie().join('\n')).toContain('gobbit_google=;');
  });

  it('callback: an oversized state redirects to google_failed, clears the cookie, skips the service', async () => {
    let called = false;
    const recorded: unknown[] = [];
    const app = build({
      finishGoogle: async () => {
        called = true;
      },
      recordGoogleInvalidQuery: (i: unknown) => recorded.push(i),
    });
    const res = await app.request(`/auth/google/callback?code=c&state=${'s'.repeat(257)}`);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('https://app.example/auth/error?reason=google_failed');
    expect(res.headers.getSetCookie().join('\n')).toMatch(/gobbit_google=;[^\n]*Max-Age=0/);
    expect(called).toBe(false);
    expect(recorded).toEqual([{ ip: expect.any(String), requestId: 'req-1' }]);
  });
});
