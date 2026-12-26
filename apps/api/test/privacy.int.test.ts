import { describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../src/lib/cookies';
import { OWNER_EMAIL, setupApiTest } from './helpers';

describe('GET /privacy (E7a)', () => {
  const ctx = setupApiTest({ env: { APP_URL: 'http://app.test' } });

  it('answers the same page to a visitor, a member and a stale cookie', async () => {
    const cookies = [undefined, ctx.asCookie(OWNER_EMAIL).Cookie!, `${SESSION_COOKIE}=stale`];
    const answers = await Promise.all(
      cookies.map(async (Cookie) => {
        const res = await ctx.app.request('/privacy', { headers: Cookie ? { Cookie } : {} });
        return [res.status, res.headers.get('Cache-Control'), await res.text()];
      }),
    );
    expect(answers[0]).toEqual([
      200,
      'public, max-age=300',
      expect.stringContaining('<h1>Privacy'),
    ]);
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
  });
});
