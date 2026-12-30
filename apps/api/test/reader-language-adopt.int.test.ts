import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { waitlistEntries, type DeckRow, type UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck } from '@gobbit/db/test';
import type { GoogleClient } from '../src/google/client';
import { GOOGLE_COOKIE } from '../src/lib/cookies';
import { personalDeckSlug } from '../src/repositories/decks.repo';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest, tokenFromMail } from './helpers';

const APP_URL = 'http://app.test';
const CLIENT_ID = 'client-id';
const ADMIN_EMAIL = 'adopt-admin@example.test';
const EVENT = 'users.reader_language_adopted';

let claims: { sub: string; email: string };
let nonce = '';
const googleClient: GoogleClient = {
  authorizeUrl: async (p) => {
    nonce = p.nonce;
    return `https://google.test/authorize?state=${p.state}`;
  },
  exchangeCode: async () => {
    const body = {
      iss: 'https://accounts.google.com',
      aud: CLIENT_ID,
      exp: Math.floor(Date.now() / 1000) + 600,
      nonce,
      email_verified: true,
      ...claims,
    };
    return `h.${Buffer.from(JSON.stringify(body)).toString('base64url')}.s`;
  },
};

/** 061 D587: each invite door gives a never-set person joining a Hebrew deck Hebrew. */
describe('reader language adoption on joining by invite (061)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: {
      APP_URL,
      CLIENT_IP_HEADER: 'x-test-ip',
      PLATFORM_ADMINS: ADMIN_EMAIL,
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 's',
    },
    googleClient,
    logger: capture.logger,
  });
  let admin: UserRow;
  let seq = 0;
  const newEmail = () => `adopt-${++seq}-${Date.now()}@example.test`;
  const nextIp = () => `10.61.0.${++seq}`;

  beforeAll(async () => {
    admin = await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL });
    await ctx.sessionFor(admin);
  });
  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;
  const userOf = async (email: string) =>
    (await q('SELECT id, reader_language FROM users WHERE email = $1', [email]))[0] as
      { id: string; reader_language: string | null } | undefined;
  const joined = async (email: string, deck: DeckRow) =>
    (
      await q(
        `SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id
         WHERE u.email = $1 AND m.deck_id = $2 AND m.accepted_at IS NOT NULL`,
        [email, deck.id],
      )
    ).length === 1;
  const adoptions = async () => {
    await capture.flush();
    return capture.lines.filter((l) => l.event === EVENT);
  };

  async function deckIn(language: 'en' | 'he') {
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { kind: 'communal' });
    await q('UPDATE decks SET language = $1 WHERE id = $2', [language, deck.id]);
    return deck;
  }
  /** The account the person already has; `chosen` is their own earlier choice. */
  async function account(email: string, chosen?: 'en') {
    const user = await createAccountUser(ctx.t.db, { email });
    if (chosen) await q('UPDATE users SET reader_language = $1 WHERE id = $2', [chosen, user.id]);
    return user;
  }

  const post = (path: string, body: object, headers: Record<string, string>) =>
    ctx.app.request(path, { method: 'POST', headers, body: JSON.stringify(body) });
  const click = (token: string) =>
    ctx.app.request(`/auth/callback?token=${encodeURIComponent(token)}`, {
      headers: { 'x-test-ip': nextIp() },
    });
  const mailSignIn = async (email: string, extra: object = {}) => {
    const res = await post(
      '/auth/magic-link',
      { email, ...extra },
      { 'Content-Type': 'application/json', 'x-test-ip': nextIp() },
    );
    expect(res.status).toBe(200);
    return tokenFromMail(ctx.mailer);
  };
  async function inviteLink(deck: DeckRow) {
    const res = await post(
      `/decks/${deck.id}/invite-links`,
      { name: 'Cousins', role: 'reader' },
      ctx.as(),
    );
    expect(res.status).toBe(201);
    return new URL((await json(res)).url).searchParams.get('t')!;
  }
  async function deckInviteToken(deck: DeckRow, email: string) {
    const res = await post(`/decks/${deck.id}/invites`, { email, role: 'reader' }, ctx.as());
    expect([200, 201]).toContain(res.status);
    return tokenFromMail(ctx.mailer);
  }
  async function google(email: string, invite?: string) {
    claims = { email, sub: `sub-${email}` };
    const ip = nextIp();
    const start = await ctx.app.request(
      `/auth/google/start${invite ? `?invite=${encodeURIComponent(invite)}` : ''}`,
      { headers: { 'x-test-ip': ip } },
    );
    expect(start.status).toBe(302);
    const state = new RegExp(`${GOOGLE_COOKIE}=([^;]+)`).exec(
      start.headers.get('Set-Cookie') ?? '',
    )![1];
    return ctx.app.request(`/auth/google/callback?code=c&state=${state}`, {
      headers: { 'x-test-ip': ip, Cookie: `${GOOGLE_COOKIE}=${state}` },
    });
  }

  /** Invites `email` to `deck` and takes the invite; `chosen` is set before it is taken. */
  type Door = (deck: DeckRow, email: string, chosen?: 'en') => Promise<Response>;
  const doors: [string, string, Door][] = [
    [
      'membership invite',
      'membership_invite',
      async (deck, email, chosen) => {
        await account(email, chosen);
        return click(await deckInviteToken(deck, email));
      },
    ],
    [
      'deck invite to a new address',
      'deck_invite',
      async (deck, email, chosen) => {
        const token = await deckInviteToken(deck, email);
        // The account can only have a choice if it appeared after the invite was mailed.
        if (chosen) await account(email, chosen);
        return click(token);
      },
    ],
    [
      'waitlist invite with a ride-along deck',
      'waitlist_invite',
      async (deck, email, chosen) => {
        const [entry] = await ctx.t.db
          .insert(waitlistEntries)
          .values({
            email,
            kind: 'family',
            source: 'landing',
            status: 'confirmed',
            confirmedAt: ctx.clock.now(),
          })
          .returning();
        const res = await post(
          `/admin/waitlist/${entry.id}/invite`,
          { deckId: deck.id, role: 'reader' },
          ctx.as(ADMIN_EMAIL),
        );
        expect([200, 201]).toContain(res.status);
        const token = tokenFromMail(ctx.mailer);
        if (chosen) await account(email, chosen);
        return click(token);
      },
    ],
    [
      'invite link signed out',
      'link_invite',
      async (deck, email, chosen) => {
        const t = await inviteLink(deck);
        const token = await mailSignIn(email, { invite: t });
        // A mail for an existing account never joins, so the account appears after it is sent.
        if (chosen) await account(email, chosen);
        return click(token);
      },
    ],
    [
      'invite link via Join',
      'link_invite',
      async (deck, email, chosen) => {
        const t = await inviteLink(deck);
        await ctx.sessionFor(await account(email, chosen));
        return post('/invite-links/accept', { token: t }, ctx.as(email));
      },
    ],
  ];

  describe.each(doors)('%s', (_name, door, take) => {
    async function run(language: 'en' | 'he', chosen?: 'en') {
      const deck = await deckIn(language);
      const email = newEmail();
      const res = await take(deck, email, chosen);
      expect(res.status).toBeLessThan(400);
      expect(await joined(email, deck)).toBe(true);
      return { deck, user: (await userOf(email))! };
    }

    it('a never-set person joining a Hebrew deck gets Hebrew, recorded once', async () => {
      const { deck, user } = await run('he');

      expect(user.reader_language).toBe('he');
      expect(await adoptions()).toHaveLength(1);
      expect(expectDecision(capture.lines, EVENT, { outcome: 'set', reason: door })).toMatchObject({
        userId: user.id,
        deckId: deck.id,
        requestId: expect.any(String),
      });
    });

    it('a person who chose English keeps it, recorded as kept', async () => {
      const { deck, user } = await run('he', 'en');

      expect(user.reader_language).toBe('en');
      expect(await adoptions()).toHaveLength(1);
      expect(
        expectDecision(capture.lines, EVENT, { outcome: 'kept', reason: 'already_set' }),
      ).toMatchObject({ userId: user.id, deckId: deck.id, requestId: expect.any(String) });
    });

    it('joining an English deck leaves it unset and records nothing', async () => {
      const { user } = await run('en');

      expect(user.reader_language).toBeNull();
      expect(await adoptions()).toEqual([]);
    });
  });

  describe('Google sign-in', () => {
    it.each([
      ['he', 'he'],
      ['en', null],
    ] as const)('carrying an invite link to a %s deck leaves %s', async (language, expected) => {
      const deck = await deckIn(language);
      const email = newEmail();

      const res = await google(email, await inviteLink(deck));

      expect(res.headers.get('Location')).toBe(`${APP_URL}/d/${deck.slug}`);
      expect(await joined(email, deck)).toBe(true);
      const user = (await userOf(email))!;
      expect(user.reader_language).toBe(expected);
      expect(await adoptions()).toHaveLength(expected ? 1 : 0);
      if (expected) {
        expect(
          expectDecision(capture.lines, EVENT, { outcome: 'set', reason: 'link_invite' }),
        ).toMatchObject({ userId: user.id, deckId: deck.id });
      }
    });

    it.each([
      ['plain sign-in', async (email: string) => click(await mailSignIn(email))],
      ['Google sign-in without an invite', (email: string) => google(email)],
    ])('%s never sets it, even for a member of a Hebrew deck', async (_n, signIn) => {
      const deck = await deckIn('he');
      const email = newEmail();
      await addMember(ctx.t.db, deck, await account(email), 'reader');

      const res = await signIn(email);

      expect(res.status).toBe(303);
      expect(res.headers.get('Location')).not.toContain('/auth/error');
      expect((await userOf(email))!.reader_language).toBeNull();
      expect(await adoptions()).toEqual([]);
    });
  });

  it('a sign-in that fails after adoption rolls it back and records nothing', async () => {
    const deck = await deckIn('he');
    const email = newEmail();
    const user = await account(email);
    // A non-default deck holds the personal slug, so onboarding fails after the accept.
    await createDeck(ctx.t.db, user, { slug: personalDeckSlug(user.accountId) });

    const res = await click(await deckInviteToken(deck, email));

    expect(res.headers.get('Location')).toBe(`${APP_URL}/auth/error?reason=onboarding`);
    expect(await joined(email, deck)).toBe(false);
    expect((await userOf(email))!.reader_language).toBeNull();
    expect(await adoptions()).toEqual([]);
  });

  it('an invite link opened by someone who already joined changes nothing', async () => {
    const email = newEmail();
    const deck = await deckIn('en');
    const user = await account(email);
    const token = await deckInviteToken(deck, email);
    await q('UPDATE memberships SET accepted_at = now() WHERE user_id = $1 AND deck_id = $2', [
      user.id,
      deck.id,
    ]);
    await q(`UPDATE decks SET language = 'he' WHERE id = $1`, [deck.id]);

    expect((await click(token)).status).toBe(303);

    expect((await userOf(email))?.reader_language).toBeNull();
    expect(await adoptions()).toEqual([]);
  });

  it('changing a deck to Hebrew afterwards does not change an existing member', async () => {
    const deck = await deckIn('en');
    const email = newEmail();
    await account(email);
    expect((await click(await deckInviteToken(deck, email))).status).toBe(303);

    const res = await ctx.app.request(`/decks/${deck.id}`, {
      method: 'PATCH',
      headers: ctx.as(),
      body: JSON.stringify({ language: 'he' }),
    });
    expect(res.status).toBe(200);

    expect((await userOf(email))!.reader_language).toBeNull();
    expect(await adoptions()).toEqual([]);
  });
});
