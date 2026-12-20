import { describe, expect, it } from 'vitest';
import { deckDomains, sessions } from '@gobbit/db';
import { eq } from 'drizzle-orm';
import { createDeck, openSession } from '@gobbit/db/test';
import { DECK_SESSION_COOKIE } from '../src/lib/cookies';
import { captureLogger } from './capture-logger';
import { setupApiTest } from './helpers';

const MAIN = 'app.test';
const DECK = 'learn.deck.test';
const capture = captureLogger();

describe('CSRF per host (062, D614)', () => {
  const ctx = setupApiTest({
    env: { APP_URL: `http://${MAIN}`, API_URL: `http://${MAIN}` },
    logger: capture.logger,
  });

  let domainId: string | undefined;
  async function deckSession() {
    if (!domainId) await addDomain();
    const { token, session } = await openSession(ctx.t.db, ctx.world.owner, { kind: 'cookie' });
    await ctx.t.db.update(sessions).set({ domainId }).where(eq(sessions.id, session.id));
    return token;
  }

  async function addDomain() {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const [domain] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: DECK, status: 'active', providerId: `p-${DECK}` })
      .returning();
    domainId = domain.id;
  }

  const form = (host: string, headers: Record<string, string>) =>
    ctx.app.request('/auth/logout', {
      method: 'POST',
      body: 'x',
      headers: { 'Content-Type': 'text/plain', Host: host, ...headers },
    });

  it('refuses a sibling origin, same-site and cross-host posts, and records the host kind', async () => {
    const token = await deckSession();
    const cookie = { Cookie: `${DECK_SESSION_COOKIE}=${token}` };
    const cases: [string, Record<string, string>, 'deck' | 'main'][] = [
      [DECK, { ...cookie, Origin: 'http://sibling.deck.test' }, 'deck'],
      [DECK, { ...cookie, 'Sec-Fetch-Site': 'same-site' }, 'deck'],
      [DECK, { ...cookie, Origin: `http://${MAIN}` }, 'deck'],
      [MAIN, { ...cookie, Origin: `http://${DECK}` }, 'main'],
    ];
    for (const [host, headers, kind] of cases) {
      capture.lines.length = 0;
      const res = await form(host, headers);
      expect(res.status).toBe(403);
      expect((await res.json()).type).toBe('/problems/csrf');
      await capture.flush();
      expect(capture.lines.find((l) => l.event === 'csrf.refused')).toMatchObject({
        outcome: 'refused',
        hostKind: kind,
        requestId: expect.any(String),
      });
    }
  });

  it('passes the deck origin itself and same-origin fetches', async () => {
    // /auth/logout revokes its session, so each call needs a fresh one.
    const cookie = async () => ({ Cookie: `${DECK_SESSION_COOKIE}=${await deckSession()}` });
    expect((await form(DECK, { ...(await cookie()), Origin: `http://${DECK}` })).status).toBe(204);
    expect(
      (await form(DECK, { ...(await cookie()), 'Sec-Fetch-Site': 'same-origin' })).status,
    ).toBe(204);
  });

  it('uses the bearer and never the cookie when both are sent', async () => {
    const token = await deckSession();
    const res = await form(DECK, {
      Cookie: `${DECK_SESSION_COOKIE}=${token}`,
      Origin: 'http://evil.test',
      Authorization: 'Bearer not-a-session',
    });
    expect(res.status).toBe(401);
  });
});
