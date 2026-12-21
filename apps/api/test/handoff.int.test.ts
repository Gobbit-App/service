import { describe, expect, it } from 'vitest';
import { deckDomains } from '@gobbit/db';
import { addMember, createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { HANDOFF_TTL_MS } from '@gobbit/shared/limits';
import { hashToken } from '../src/lib/tokens';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const MAIN = 'app.test';

/** 062 D601, FR-024: a main session carries a member to the deck host through a 60 s single-use link. */
describe('hand-off (062, D601)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { APP_URL: `http://${MAIN}`, CLIENT_IP_HEADER: 'x-test-ip' },
    logger: capture.logger,
  });

  let n = 0;
  const ip = () => `10.3.0.${++n}`;
  async function setup(status: 'active' | 'pending' = 'active') {
    const hostname = `ho${++n}.deck.test`;
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { kind: 'shared' });
    const [domain] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname, status, providerId: `p-${hostname}` })
      .returning();
    const user = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, user, 'editor');
    const { token } = await openSession(ctx.t.db, user, { kind: 'cookie' });
    return { deck, domain, user, hostname, cookie: `gobbit_session=${token}` };
  }
  const handoff = (id: string, cookie: string, host = MAIN, body: object = {}) =>
    ctx.app.request(`/decks/${id}/handoff`, {
      method: 'POST',
      headers: {
        host,
        Cookie: cookie,
        Origin: `http://${host}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  const consume = (host: string, token: string) =>
    ctx.app.request(`/auth/callback?token=${encodeURIComponent(token)}`, {
      headers: { host, 'x-test-ip': ip() },
    });
  const tokenOf = (url: string) => new URL(url).searchParams.get('token')!;

  it('mints a 60 s link on the deck host, consumed once into a scoped session', async () => {
    const s = await setup();
    const res = await handoff(s.deck.id, s.cookie, MAIN, { next: '/c/general' });
    expect(res.status).toBe(200);
    const { url } = await json(res);
    expect(url).toMatch(new RegExp(`^http://${s.hostname}/api/auth/callback\\?token=`));
    const token = tokenOf(url);

    const { rows } = await ctx.t.pool.query(
      'SELECT purpose, domain_id, next, expires_at FROM magic_links WHERE token_hash = $1',
      [hashToken(token)],
    );
    expect(rows[0]).toMatchObject({
      purpose: 'handoff',
      domain_id: s.domain.id,
      next: '/c/general',
    });
    const left = rows[0].expires_at.getTime() - ctx.clock.now().getTime();
    expect(left).toBeGreaterThan(HANDOFF_TTL_MS - 5000);
    expect(left).toBeLessThanOrEqual(HANDOFF_TTL_MS);

    const ok = await consume(s.hostname, token);
    expect(ok.status).toBe(303);
    expect(ok.headers.get('Location')).toBe('/c/general');
    const session = /__Host-gobbit_session=([^;]+)/.exec(ok.headers.get('Set-Cookie')!)![1];
    const me = await ctx.app.request('/me', {
      headers: { host: s.hostname, Cookie: `__Host-gobbit_session=${session}` },
    });
    expect(me.status).toBe(200);

    const again = await consume(s.hostname, token);
    expect(again.headers.get('Location')).toBe('/auth/error?reason=used');
    expect(again.headers.get('Set-Cookie')).toBeNull();

    await capture.flush();
    expectDecision(capture.lines, 'auth.handoff', { outcome: 'issued' });
    expect(expectDecision(capture.lines, 'auth.handoff', { outcome: 'accepted' }).userId).toBe(
      s.user.id,
    );
    expectDecision(capture.lines, 'auth.handoff', { outcome: 'refused', reason: 'used' });
  });

  it('expires after 60 s', async () => {
    const s = await setup();
    const token = tokenOf((await json(await handoff(s.deck.id, s.cookie))).url);
    ctx.clock.advance(HANDOFF_TTL_MS + 1);
    try {
      const res = await consume(s.hostname, token);
      expect(res.headers.get('Location')).toBe('/auth/error?reason=expired');
    } finally {
      ctx.clock.reset();
    }
    await capture.flush();
    expectDecision(capture.lines, 'auth.handoff', { outcome: 'refused', reason: 'expired' });
  });

  it('a tampered token signs nobody in', async () => {
    const s = await setup();
    const token = tokenOf((await json(await handoff(s.deck.id, s.cookie))).url);
    const res = await consume(
      s.hostname,
      `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`,
    );
    expect(res.headers.get('Location')).toBe('/auth/error?reason=invalid');
    expect(res.headers.get('Set-Cookie')).toBeNull();
  });

  it('refuses it on main and on another host, and leaves it usable on its own', async () => {
    const s = await setup();
    const other = await setup();
    const token = tokenOf((await json(await handoff(s.deck.id, s.cookie))).url);
    for (const host of [MAIN, other.hostname]) {
      const res = await consume(host, token);
      expect(res.headers.get('Location')).toMatch(/\/auth\/error\?reason=wrong_host$/);
      expect(res.headers.get('Set-Cookie')).toBeNull();
    }
    await capture.flush();
    expectDecision(capture.lines, 'auth.handoff', { outcome: 'refused', reason: 'wrong_host' });
    expect((await consume(s.hostname, token)).status).toBe(303);
  });

  it('refuses a member removed before consume (not_member)', async () => {
    const s = await setup();
    const token = tokenOf((await json(await handoff(s.deck.id, s.cookie))).url);
    await ctx.t.pool.query('UPDATE memberships SET deleted_at = now() WHERE deck_id = $1', [
      s.deck.id,
    ]);
    const res = await consume(s.hostname, token);
    expect(res.headers.get('Location')).toBe('/auth/error?reason=not_member');
    expect(res.headers.get('Set-Cookie')).toBeNull();
    await capture.flush();
    expectDecision(capture.lines, 'auth.handoff', { outcome: 'refused', reason: 'not_member' });
  });

  it('is refused from a scoped session, and 404 for a non-member or a domain not active', async () => {
    const s = await setup();
    const scoped = await openSession(ctx.t.db, s.user, { kind: 'cookie', domainId: s.domain.id });
    const refused = await handoff(s.deck.id, `__Host-gobbit_session=${scoped.token}`, s.hostname);
    expect(refused.status).toBe(403);
    expect((await json(refused)).type).toContain('account-action');

    const stranger = await createAccountUser(ctx.t.db);
    const { token } = await openSession(ctx.t.db, stranger, { kind: 'cookie' });
    expect((await handoff(s.deck.id, `gobbit_session=${token}`)).status).toBe(404);

    const p = await setup('pending');
    expect((await handoff(p.deck.id, p.cookie)).status).toBe(404);
  });
});
