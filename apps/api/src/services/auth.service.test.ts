import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  RATE_MAGIC_LINK_PER_EMAIL,
  RATE_CALLBACK_PER_IP_DEFAULT,
  RATE_MAGIC_LINK_PER_IP_DEFAULT,
  SESSION_TOUCH_INTERVAL_MS,
} from '@gobbit/shared';
import type { RegistrationMode } from '@gobbit/shared/auth';
import type { Authenticated } from '../types';
import { hashToken } from '../lib/tokens';
import { HttpError } from '../errors/http-errors';
import { captureLogger, expectDecision } from '../../test/capture-logger';
import { decisionLogger } from '../lib/decision-event';
import { createLogHash } from '../lib/log-hash';
import { AUTH_DECISION_LEVELS, type AuthDecisions } from './auth.events';
import { classifyMagicLinkFailure, createAuthService, MagicLinkFailure } from './auth.service';
import { RegistrationClosed } from './users.service';
import { signInEmail } from '../mail/templates';

vi.mock('../mail/templates', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../mail/templates')>();
  return { ...actual, signInEmail: vi.fn(actual.signInEmail) };
});

const NOW = new Date('2026-01-10T12:00:00.000Z');
const user = { id: 'u1', accountId: 'a1', email: 'a@b.co', displayName: 'a' };

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 's1',
    userId: 'u1',
    tokenHash: hashToken('tok'),
    kind: 'cookie',
    lastSeenAt: NOW,
    expiresAt: new Date(NOW.getTime() + 1000),
    ...overrides,
  } as any;
}

describe('classifyMagicLinkFailure', () => {
  it('is invalid when no row exists', () => {
    expect(classifyMagicLinkFailure(null)).toBe('invalid');
  });

  it('is used when the row was consumed', () => {
    expect(classifyMagicLinkFailure({ usedAt: new Date() })).toBe('used');
  });

  it('is expired when the row is unused', () => {
    expect(classifyMagicLinkFailure({ usedAt: null })).toBe('expired');
  });

  describe('replaced (055, D505)', () => {
    const created = new Date('2026-01-01T00:00:00.000Z');
    const row = { usedAt: null, createdAt: created };

    it('is replaced when the invite was re-sent after the link was made', () => {
      expect(classifyMagicLinkFailure(row, new Date('2026-01-02T00:00:00.000Z'))).toBe('replaced');
    });

    it.each([new Date('2025-12-31T00:00:00.000Z'), created, null, undefined])(
      'is expired when the invite was not re-sent after it (%s)',
      (invitedAt) => {
        expect(classifyMagicLinkFailure(row, invitedAt)).toBe('expired');
      },
    );

    it('stays used for a consumed link', () => {
      const used = { usedAt: new Date(), createdAt: created };
      expect(classifyMagicLinkFailure(used, new Date('2026-01-02T00:00:00.000Z'))).toBe('used');
    });
  });
});

function idToken(over: Record<string, unknown>) {
  const claims = {
    iss: 'https://accounts.google.com',
    aud: 'cid',
    exp: Math.floor(Date.now() / 1000) + 600,
    nonce: 'n1',
    sub: 'sub-1',
    email: 'a@b.co',
    email_verified: true,
    ...over,
  };
  return `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
}

describe('createAuthService', () => {
  let sessions: any;
  let magicLinks: any;
  let rateLimits: any;
  let mailer: any;
  let log: ReturnType<typeof vi.fn<(message: string, err?: unknown) => void>>;
  let usersService: any;
  let memberships: any;
  let decks: any;
  let users: any;
  let waitlistEntries: any;
  let transaction: any;
  let waitlist: any;
  let invites: any;
  let deckInvites: any;
  let inviterStillOwner: any;
  let googleClient: any;
  let googleSignIns: any;
  let google: any;
  let order: string[];
  let capture: ReturnType<typeof captureLogger>;
  let service: ReturnType<typeof createAuthService>;

  const build = (
    mode: RegistrationMode,
    limits: { MAGIC_LINK_PER_IP_PER_HOUR?: number; CALLBACK_PER_IP_PER_HOUR?: number } = {},
    platformAdmins: { is: () => boolean } = { is: () => true },
  ) =>
    createAuthService({
      env: {
        API_URL: 'https://api.test',
        MAGIC_LINK_TTL_MINUTES: 15,
        SESSION_TTL_DAYS: 30,
        MAGIC_LINK_PER_IP_PER_HOUR: RATE_MAGIC_LINK_PER_IP_DEFAULT,
        CALLBACK_PER_IP_PER_HOUR: RATE_CALLBACK_PER_IP_DEFAULT,
        GOOGLE_CLIENT_ID: 'cid',
        GOOGLE_ISSUER_URL: 'https://accounts.google.com',
        ...limits,
      },
      now: () => NOW,
      mailer,
      sessions,
      magicLinks,
      transaction,
      handoff: {} as never,
      rateLimits,
      usersService,
      waitlist,
      invites,
      deckInvites,
      inviterStillOwner,
      platformAdmins,
      waitlistEntries,
      googleClient,
      googleSignIns,
      mode,
      logHash: createLogHash('k'.repeat(32)),
      decisions: decisionLogger<AuthDecisions>('auth', {
        parent: capture.logger,
        levels: AUTH_DECISION_LEVELS,
      }),
      log,
    });

  beforeEach(() => {
    sessions = {
      create: vi.fn(async (input) => ({ id: 'new', ...input })),
      findSecondStepAt: vi.fn().mockResolvedValue(null),
      findActiveByTokenHash: vi.fn(),
      touch: vi.fn(),
    };
    magicLinks = {
      create: vi.fn(),
      consume: vi.fn(),
      findByTokenHash: vi.fn(),
    };
    rateLimits = {
      enforce: vi.fn().mockResolvedValue(undefined),
      check: vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 60 }),
    };
    mailer = { send: vi.fn().mockResolvedValue(undefined) };
    usersService = {
      findExisting: vi.fn().mockResolvedValue(user),
      isClosed: vi.fn().mockResolvedValue(false),
      register: vi.fn().mockResolvedValue({ user, created: false }),
      ensurePersonalDeck: vi.fn().mockResolvedValue(undefined),
    };
    memberships = {
      findById: vi.fn(),
      findActive: vi.fn().mockResolvedValue(null),
      accept: vi.fn().mockResolvedValue(undefined),
    };
    decks = { findById: vi.fn().mockResolvedValue({ id: 'd1', ownerAccountId: user.accountId }) };
    users = { findById: vi.fn().mockResolvedValue(user) };
    // Fake transaction: runs the callback against the same fakes (rollback is covered by the int test).
    const repos = {
      sessions,
      magicLinks,
      memberships,
      decks,
      users,
      google: new Proxy({}, { get: (_t, k) => google[k] }),
      usersService,
      tx: { execute: vi.fn() },
      deckInvites: { findById: vi.fn(), waitingFor: vi.fn().mockResolvedValue([]) },
      waitlist: { findInvitedUnexpired: vi.fn().mockResolvedValue(null) },
      acceptInvite: vi.fn(),
    };
    order = [];
    google = {
      findIdentityBySubject: vi.fn().mockResolvedValue(null),
      findIdentityByUser: vi.fn().mockResolvedValue(null),
      linkIdentity: vi.fn().mockResolvedValue({ id: 'gi1' }),
    };
    transaction = vi.fn((fn) => {
      order.push('transaction');
      return fn(repos);
    });
    googleSignIns = {
      createAttempt: vi.fn().mockResolvedValue({}),
      consumeAttempt: vi.fn(async () => {
        order.push('consume');
        return { nonce: 'n1', codeVerifier: 'v1', next: '/d/x' };
      }),
    };
    googleClient = {
      authorizeUrl: vi.fn().mockResolvedValue('https://g.test/authorize'),
      exchangeCode: vi.fn(async () => {
        order.push('exchange');
        return idToken({});
      }),
    };

    waitlist = { join: vi.fn().mockResolvedValue('created') };
    invites = { findWaiting: vi.fn().mockResolvedValue({ id: 'link-1' }), recordJoin: vi.fn() };
    deckInvites = { waitingFor: vi.fn().mockResolvedValue([]) };
    waitlistEntries = { findInvitedUnexpired: vi.fn().mockResolvedValue(null) };
    inviterStillOwner = vi.fn().mockResolvedValue(true);
    capture = captureLogger();
    log = vi.fn();
    service = build('waitlist');
  });

  describe('authenticate', () => {
    it('returns null without credentials', async () => {
      await expect(service.authenticate({})).resolves.toBeNull();
      expect(sessions.findActiveByTokenHash).not.toHaveBeenCalled();
    });

    it('returns null for an unknown token', async () => {
      sessions.findActiveByTokenHash.mockResolvedValue(null);
      await expect(service.authenticate({ cookie: 'tok' })).resolves.toBeNull();
    });

    it('does not touch a session seen within the interval', async () => {
      const session = sessionRow({
        lastSeenAt: new Date(NOW.getTime() - SESSION_TOUCH_INTERVAL_MS),
      });
      sessions.findActiveByTokenHash.mockResolvedValue({ session, user });

      const result = await service.authenticate({ cookie: 'tok' });

      expect(sessions.touch).not.toHaveBeenCalled();
      expect(result).toMatchObject({ via: 'cookie', session });
    });

    it('touches and slides expiry after the interval', async () => {
      const session = sessionRow({
        lastSeenAt: new Date(NOW.getTime() - SESSION_TOUCH_INTERVAL_MS - 1),
      });
      sessions.findActiveByTokenHash.mockResolvedValue({ session, user });

      const result = await service.authenticate({ cookie: 'tok' });

      const expectedExpiry = new Date(NOW.getTime() + 30 * 86_400_000);
      expect(sessions.touch).toHaveBeenCalledWith('s1', NOW, expectedExpiry);
      expect(result?.session.lastSeenAt).toEqual(NOW);
      expect(result?.session.expiresAt).toEqual(expectedExpiry);
    });

    it('never shortens a longer expiry when sliding (seeded smoke session, D43)', async () => {
      const longExpiry = new Date(NOW.getTime() + 365 * 86_400_000);
      const session = sessionRow({
        lastSeenAt: new Date(NOW.getTime() - SESSION_TOUCH_INTERVAL_MS - 1),
        expiresAt: longExpiry,
      });
      sessions.findActiveByTokenHash.mockResolvedValue({ session, user });

      const result = await service.authenticate({ bearer: 'tok' });

      expect(sessions.touch).toHaveBeenCalledWith('s1', NOW, longExpiry);
      expect(result?.session.expiresAt).toEqual(longExpiry);
    });

    it('prefers the bearer over the cookie', async () => {
      sessions.findActiveByTokenHash.mockResolvedValue({ session: sessionRow(), user });
      const result = await service.authenticate({ bearer: 'tok', cookie: 'other' });
      expect(result?.via).toBe('bearer');
      expect(sessions.findActiveByTokenHash).toHaveBeenCalledWith(hashToken('tok'), NOW);
    });

    it('rejects a row whose hash does not match', async () => {
      sessions.findActiveByTokenHash.mockResolvedValue({
        session: sessionRow({ tokenHash: hashToken('different') }),
        user,
      });
      await expect(service.authenticate({ cookie: 'tok' })).resolves.toBeNull();
    });
  });

  describe('exchangeForBearer', () => {
    const auth = (via: string, kind: string) =>
      ({ user, via, session: sessionRow({ kind }) }) as unknown as Authenticated;

    it('mints nothing from a session that ended while the request ran', async () => {
      sessions.findSecondStepAt.mockResolvedValue(undefined);
      const err = await service.exchangeForBearer(auth('cookie', 'cookie'), null).catch((e) => e);
      expect(err.type).toBe('/problems/session-invalid');
      expect(sessions.create).not.toHaveBeenCalled();
    });

    it('mints a separate bearer session for a cookie session', async () => {
      const result = await service.exchangeForBearer(auth('cookie', 'cookie'), 'ua');
      expect(sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u1', kind: 'bearer', userAgent: 'ua' }),
      );
      expect(result.token).toEqual(expect.any(String));
      expect(result.expiresAt).toEqual(new Date(NOW.getTime() + 30 * 86_400_000));
    });

    it('refuses a request authenticated via bearer', async () => {
      const err = await service.exchangeForBearer(auth('bearer', 'cookie'), null).catch((e) => e);
      expect(err).toBeInstanceOf(HttpError);
      expect(err.type).toBe('/problems/cookie-session-required');
      expect(sessions.create).not.toHaveBeenCalled();
    });

    it('refuses a bearer-kind session even via cookie', async () => {
      const err = await service.exchangeForBearer(auth('cookie', 'bearer'), null).catch((e) => e);
      expect(err.status).toBe(403);
      expect(sessions.create).not.toHaveBeenCalled();
    });
  });

  describe('requestMagicLink', () => {
    it('checks the email limit before the IP limit', async () => {
      await service.requestMagicLink({ email: '  A@B.co ', ip: '1.2.3.4', requestId: 'r' });

      expect(rateLimits.check).toHaveBeenNthCalledWith(
        1,
        `magic-link:email:${hashToken('a@b.co')}`,
        RATE_MAGIC_LINK_PER_EMAIL,
      );
      expect(rateLimits.check).toHaveBeenNthCalledWith(
        2,
        'magic-link:ip:1.2.3.4',
        RATE_MAGIC_LINK_PER_IP_DEFAULT,
      );
    });

    it('drops a closed address with no lookup, link or mail (D572)', async () => {
      usersService.isClosed.mockResolvedValue(true);

      await service.requestMagicLink({ email: 'a@b.co', ip: '1.2.3.4', requestId: 'r' });

      expect(usersService.findExisting).not.toHaveBeenCalled();
      expect(magicLinks.create).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
      await capture.flush();
      expectDecision(capture.lines, 'auth.magic_link', {
        outcome: 'dropped',
        reason: 'account_closed',
      });
    });

    it('reads the per-IP limit from env', async () => {
      await build('waitlist', { MAGIC_LINK_PER_IP_PER_HOUR: 2 }).requestMagicLink({
        email: 'a@b.co',
        ip: '1.2.3.4',
        requestId: 'r',
      });
      expect(rateLimits.check).toHaveBeenNthCalledWith(2, 'magic-link:ip:1.2.3.4', 2);
    });

    it('stores a hashed link and mails the callback URL', async () => {
      await service.requestMagicLink({ email: 'A@B.co', ip: '1.2.3.4', requestId: 'r' });

      const created = magicLinks.create.mock.calls[0][0];
      expect(created).toMatchObject({
        email: 'a@b.co',
        purpose: 'sign_in',
        requestedIp: '1.2.3.4',
      });
      expect(created.expiresAt).toEqual(new Date(NOW.getTime() + 15 * 60_000));

      const mail = mailer.send.mock.calls[0][0];
      expect(mail.to).toBe('a@b.co');
      const token = new URL(mail.text.match(/https:\/\/\S+/)[0]).searchParams.get('token')!;
      expect(hashToken(token)).toBe(created.tokenHash);
    });

    it('stores a safe next path with the link', async () => {
      await service.requestMagicLink({
        email: 'a@b.co',
        ip: 'ip',
        next: '/d/family',
        requestId: 'r',
      });
      expect(magicLinks.create.mock.calls[0][0].next).toBe('/d/family');
    });

    it.each(['//evil.com', 'https://evil.com', '/\\evil', '/'])(
      'drops an unsafe next %j',
      async (next) => {
        await service.requestMagicLink({ email: 'a@b.co', ip: 'ip', next, requestId: 'r' });
        expect(magicLinks.create.mock.calls[0][0].next).toBeUndefined();
      },
    );

    it('stops at the email limit without touching the IP limit or sending', async () => {
      rateLimits.check.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 60 });
      await expect(
        service.requestMagicLink({ email: 'a@b.co', ip: 'ip', requestId: 'r' }),
      ).rejects.toThrow();
      expect(rateLimits.check).toHaveBeenCalledTimes(1);
      expect(magicLinks.create).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
    });
  });

  describe('requestMagicLink for a password (065, D646)', () => {
    const request = {
      email: ' A@B.co ',
      ip: '1.2.3.4',
      requestId: 'r',
      setPassword: true as const,
    };

    it('creates a flagged link, mails the set-password page and records the intent', async () => {
      await service.requestMagicLink(request);

      const created = magicLinks.create.mock.calls[0][0];
      expect(created).toMatchObject({ purpose: 'sign_in', setsPassword: true, email: 'a@b.co' });
      const mail = mailer.send.mock.calls[0][0];
      expect(mail.kind).toBe('sign_in');
      const url = new URL(mail.text.match(/https:\/\/\S+/)[0]);
      expect(url.pathname).toBe('/set-password');
      expect(url.search).toBe('');
      const fragment = new URLSearchParams(url.hash.slice(1));
      expect(fragment.get('email')).toBe('a@b.co');
      expect(hashToken(fragment.get('t')!)).toBe(created.tokenHash);
      await capture.flush();
      expect(expectDecision(capture.lines, 'auth.magic_link', { outcome: 'sent' })).toMatchObject({
        intent: 'password',
      });
    });

    it('counts against the same limits as a sign-in link', async () => {
      await service.requestMagicLink({ ...request, setPassword: undefined });
      await service.requestMagicLink(request);
      const keys = rateLimits.check.mock.calls.map((c: unknown[]) => c[0]);
      expect(keys.slice(2)).toEqual(keys.slice(0, 2));
    });

    it('lists an unknown address in waitlist mode instead', async () => {
      usersService.findExisting.mockResolvedValue(null);
      await service.requestMagicLink(request);
      expect(waitlist.join).toHaveBeenCalledTimes(1);
      expect(magicLinks.create).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.magic_link', { outcome: 'waitlisted' }),
      ).toMatchObject({ intent: 'password' });
    });

    it('drops a closed account with the usual answer', async () => {
      usersService.isClosed.mockResolvedValue(true);
      await expect(service.requestMagicLink(request)).resolves.toBeUndefined();
      expect(magicLinks.create).not.toHaveBeenCalled();
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.magic_link', {
          outcome: 'dropped',
          reason: 'account_closed',
        }),
      ).toMatchObject({ intent: 'password' });
    });

    it('is refused on a deck host before anything else happens', async () => {
      const err = await service
        .requestMagicLink({
          ...request,
          host: {
            kind: 'deck',
            deckId: 'd1',
            domainId: 'dom1',
            origin: 'https://deck.test',
            language: 'en',
          } as never,
        })
        .catch((e) => e);
      expect(err).toBeInstanceOf(HttpError);
      expect(err.status).toBe(400);
      expect(magicLinks.create).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.magic_link', {
          outcome: 'refused',
          reason: 'wrong_host',
        }),
      ).toMatchObject({ intent: 'password' });
    });

    it('leaves the row, mail and event of a plain sign-in link as they were', async () => {
      await service.requestMagicLink({ email: 'a@b.co', ip: '1.2.3.4', requestId: 'r' });
      expect(magicLinks.create.mock.calls[0][0].setsPassword).toBeFalsy();
      expect(mailer.send.mock.calls[0][0].text).toContain('/auth/callback?token=');
      expect(signInEmail).toHaveBeenCalled();
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.magic_link', { outcome: 'sent' }),
      ).not.toHaveProperty('intent');
    });
  });

  describe('consumeMagicLink', () => {
    it('throws a classified failure when the link cannot be consumed', async () => {
      magicLinks.consume.mockResolvedValue(null);
      magicLinks.findByTokenHash.mockResolvedValue({ usedAt: new Date() });

      const err = await service
        .consumeMagicLink({ token: 't', ip: 'ip', userAgent: null, requestId: 'r' })
        .catch((e) => e);

      expect(err).toBeInstanceOf(MagicLinkFailure);
      expect(err.reason).toBe('used');
    });

    it('reads the per-IP callback limit from env and propagates a 429', async () => {
      const err = new Error('limited');
      rateLimits.enforce.mockRejectedValueOnce(err);
      await expect(
        build('waitlist', { CALLBACK_PER_IP_PER_HOUR: 2 }).consumeMagicLink({
          token: 't',
          ip: '1.2.3.4',
          userAgent: null,
          requestId: 'r',
        }),
      ).rejects.toBe(err);
      expect(rateLimits.enforce).toHaveBeenCalledWith('callback:ip:1.2.3.4', 2);
    });

    it('opens a cookie session for a sign-in link', async () => {
      magicLinks.consume.mockResolvedValue({ purpose: 'sign_in', email: 'a@b.co', next: '/d/x' });

      const result = await service.consumeMagicLink({
        token: 't',
        ip: 'ip',
        userAgent: 'ua',
        requestId: 'r',
      });

      expect(result).toMatchObject({ next: '/d/x', user });
      expect(sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'cookie', userId: 'u1', userAgent: 'ua' }),
      );
    });

    it('runs consume, onboarding and session creation in one transaction', async () => {
      magicLinks.consume.mockResolvedValue({ purpose: 'sign_in', email: 'a@b.co', next: null });

      await service.consumeMagicLink({ token: 't', ip: 'ip', userAgent: null, requestId: 'r' });

      expect(transaction).toHaveBeenCalledTimes(1);
      expect(usersService.ensurePersonalDeck).toHaveBeenCalledWith(user);
    });

    it('fails with onboarding and opens no session when the personal deck cannot be ensured', async () => {
      magicLinks.consume.mockResolvedValue({ purpose: 'sign_in', email: 'a@b.co', next: null });
      usersService.ensurePersonalDeck.mockRejectedValue(new Error('db down'));

      const err = await service
        .consumeMagicLink({ token: 't', ip: 'ip', userAgent: null, requestId: 'r' })
        .catch((e) => e);

      expect(err).toBeInstanceOf(MagicLinkFailure);
      expect(err.reason).toBe('onboarding');
      expect(sessions.create).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith('onboarding failed', expect.any(Error));
    });

    it('ensures the personal deck before the session is created', async () => {
      magicLinks.consume.mockResolvedValue({ purpose: 'sign_in', email: 'a@b.co', next: null });

      await service.consumeMagicLink({ token: 't', ip: 'ip', userAgent: null, requestId: 'r' });

      const ensureOrder = usersService.ensurePersonalDeck.mock.invocationCallOrder[0];
      const sessionOrder = sessions.create.mock.invocationCallOrder[0];
      expect(ensureOrder).toBeLessThan(sessionOrder);
    });

    it('onboards the invitee, keeps next and accepts the invite', async () => {
      magicLinks.consume.mockResolvedValue({
        purpose: 'invite',
        email: 'a@b.co',
        membershipId: 'm1',
        next: '/d/x',
      });
      memberships.findById.mockResolvedValue({
        id: 'm1',
        deckId: 'd1',
        userId: 'u1',
        invitedBy: 'u1',
        deletedAt: null,
      });

      const result = await service.consumeMagicLink({
        token: 't',
        ip: 'ip',
        userAgent: null,
        requestId: 'r',
      });

      expect(result).toMatchObject({ next: '/d/x', user });
      expect(usersService.ensurePersonalDeck).toHaveBeenCalledWith(user);
      expect(memberships.accept).toHaveBeenCalledWith('m1', NOW);
    });

    it('does not onboard when the link is unusable', async () => {
      magicLinks.consume.mockResolvedValue(null);
      magicLinks.findByTokenHash.mockResolvedValue(null);

      await expect(
        service.consumeMagicLink({ token: 't', ip: 'ip', userAgent: null, requestId: 'r' }),
      ).rejects.toMatchObject({ reason: 'invalid' });
      expect(usersService.ensurePersonalDeck).not.toHaveBeenCalled();
    });
  });
  describe('requestMagicLink with an invite (052, D472)', () => {
    const request = {
      email: 'New@Example.test',
      ip: '1.2.3.4',
      requestId: 'req-1',
      invite: 'tok-secret',
    };

    it('sends an existing account a plain link whose next is the join page', async () => {
      await service.requestMagicLink(request);

      expect(invites.findWaiting).toHaveBeenCalledWith('tok-secret');
      const created = magicLinks.create.mock.calls[0][0];
      expect(created.next).toBe('/join?t=tok-secret');
      expect(created.inviteLinkId).toBeUndefined();
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.magic_link', { outcome: 'sent' }).via,
      ).toBeUndefined();
    });

    it.each(['waitlist', 'open'] as const)(
      'mails an unknown address a link carrying the waiting invite in %s mode',
      async (mode) => {
        service = build(mode);
        usersService.findExisting.mockResolvedValue(null);

        await service.requestMagicLink(request);

        expect(invites.findWaiting).toHaveBeenCalledWith('tok-secret');
        expect(waitlist.join).not.toHaveBeenCalled();
        expect(magicLinks.create.mock.calls[0][0]).toMatchObject({
          email: 'new@example.test',
          purpose: 'sign_in',
          inviteLinkId: 'link-1',
        });
        expect(mailer.send).toHaveBeenCalledTimes(1);
        await capture.flush();
        expectDecision(capture.lines, 'auth.magic_link', {
          outcome: 'sent',
          via: 'invite_link',
          linkId: 'link-1',
        });
        const logged = JSON.stringify(capture.lines);
        expect(logged).not.toContain('tok-secret');
        expect(logged).not.toContain('example.test');
      },
    );

    it('falls back to the waitlist for an unknown address when the invite has stopped', async () => {
      usersService.findExisting.mockResolvedValue(null);
      invites.findWaiting.mockResolvedValue(null);

      await service.requestMagicLink(request);

      expect(waitlist.join).toHaveBeenCalledTimes(1);
      expect(magicLinks.create).not.toHaveBeenCalled();
      await capture.flush();
      expectDecision(capture.lines, 'auth.magic_link', { outcome: 'waitlisted' });
    });

    it('sends a plain link in open mode when the invite has stopped', async () => {
      service = build('open');
      usersService.findExisting.mockResolvedValue(null);
      invites.findWaiting.mockResolvedValue(null);

      await service.requestMagicLink(request);

      expect(magicLinks.create.mock.calls[0][0].inviteLinkId).toBeUndefined();
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.magic_link', { outcome: 'sent' }).via,
      ).toBeUndefined();
    });
  });

  describe('requestMagicLink with a waiting deck invite (055, D512)', () => {
    const request = { email: 'New@Example.test', ip: '1.2.3.4', requestId: 'req-1' };
    const waiting = { id: 'di-1', deckId: 'd1', invitedBy: 'u9' };

    beforeEach(() => {
      usersService.findExisting.mockResolvedValue(null);
      deckInvites.waitingFor.mockResolvedValue([waiting]);
    });

    it.each(['waitlist', 'open'] as const)(
      'mails an unknown address a link, via deck_invite, in %s mode',
      async (mode) => {
        service = build(mode);

        await service.requestMagicLink(request);

        expect(deckInvites.waitingFor).toHaveBeenCalledWith('new@example.test', NOW);
        expect(inviterStillOwner).toHaveBeenCalledWith('u9', 'd1');
        expect(waitlist.join).not.toHaveBeenCalled();
        expect(magicLinks.create.mock.calls[0][0]).toMatchObject({
          email: 'new@example.test',
          purpose: 'sign_in',
        });
        expect(mailer.send).toHaveBeenCalledTimes(1);
        await capture.flush();
        expectDecision(capture.lines, 'auth.magic_link', { outcome: 'sent', via: 'deck_invite' });
        expect(JSON.stringify(capture.lines)).not.toContain('example.test');
      },
    );

    it.each([
      ['per_email', 0],
      ['per_ip', 1],
    ] as const)('refuses %s with 429 before any invite lookup', async (reason, passed) => {
      for (let i = 0; i < passed; i++) {
        rateLimits.check.mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 60 });
      }
      rateLimits.check.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });

      const err = await service.requestMagicLink(request).catch((e) => e);

      expect(err).toBeInstanceOf(HttpError);
      expect(err.status).toBe(429);
      expect(deckInvites.waitingFor).not.toHaveBeenCalled();
      expect(magicLinks.create).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
      await capture.flush();
      expectDecision(capture.lines, 'auth.magic_link', { outcome: 'refused', reason });
    });

    it('lets an unexpired invited entry through, tied to the link, via waitlist_invite', async () => {
      deckInvites.waitingFor.mockResolvedValue([]);
      waitlistEntries.findInvitedUnexpired.mockResolvedValue({
        id: 'w1',
        deckInviteId: null,
        inviterEmail: 'a@x.test',
      });

      await service.requestMagicLink(request);

      expect(waitlist.join).not.toHaveBeenCalled();
      expect(magicLinks.create.mock.calls[0][0]).toMatchObject({ waitlistEntryId: 'w1' });
      await capture.flush();
      expectDecision(capture.lines, 'auth.magic_link', { outcome: 'sent', via: 'waitlist_invite' });
    });

    it('does not take an invited entry whose admin is no longer a platform admin', async () => {
      deckInvites.waitingFor.mockResolvedValue([]);
      waitlistEntries.findInvitedUnexpired.mockResolvedValue({
        id: 'w1',
        deckInviteId: null,
        inviterEmail: 'a@x.test',
      });
      service = build('waitlist', {}, { is: () => false });

      await service.requestMagicLink(request);

      expect(magicLinks.create).not.toHaveBeenCalled();
      expect(waitlist.join).toHaveBeenCalledTimes(1);
    });

    it('does not take an invite whose inviter is no longer an owner as a candidate', async () => {
      inviterStillOwner.mockResolvedValue(false);

      await service.requestMagicLink(request);

      expect(magicLinks.create).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
      expect(waitlist.join).toHaveBeenCalledTimes(1);
      await capture.flush();
      expectDecision(capture.lines, 'auth.magic_link', { outcome: 'waitlisted' });
    });
  });

  describe('sign-in mail language (054, D496)', () => {
    const request = { email: 'a@b.co', ip: '1.2.3.4', requestId: 'req-1', invite: 'tok-secret' };
    const languageSent = () => vi.mocked(signInEmail).mock.calls.at(-1)?.[0] as any;

    it('uses the invite deck language for an existing account', async () => {
      invites.findWaiting.mockResolvedValue({ id: 'link-1', language: 'he' });
      await service.requestMagicLink(request);
      expect(languageSent().language).toBe('he');
      expect(magicLinks.create.mock.calls[0][0].next).toBe('/join?t=tok-secret');
    });

    it('uses the invite deck language for a new account', async () => {
      usersService.findExisting.mockResolvedValue(null);
      invites.findWaiting.mockResolvedValue({ id: 'link-1', language: 'he' });
      await service.requestMagicLink(request);
      expect(languageSent().language).toBe('he');
    });

    it('falls back to en for a stopped or unknown token', async () => {
      invites.findWaiting.mockResolvedValue(null);
      await service.requestMagicLink(request);
      expect(languageSent().language).toBe('en');
    });

    it('falls back to en without a token', async () => {
      await service.requestMagicLink({ ...request, invite: undefined });
      expect(invites.findWaiting).not.toHaveBeenCalled();
      expect(languageSent().language).toBe('en');
    });
  });

  describe('consumeMagicLink through an invite link (052)', () => {
    it('records the join after commit with via sign_in', async () => {
      const link = { id: 'link-1', deckId: 'd1', token: 'tok', createdBy: 'u9' };
      const res = { result: 'accepted', link, deck: { id: 'd1', slug: 'fam', name: 'Fam' } };
      const repos = {
        sessions,
        magicLinks,
        memberships,
        decks,
        users,
        usersService,
        acceptInvite: vi.fn().mockResolvedValue(res),
        tx: { execute: vi.fn() },
      };
      transaction.mockImplementationOnce((fn: (r: unknown) => unknown) => fn(repos));
      magicLinks.consume.mockResolvedValue({
        purpose: 'sign_in',
        email: 'a@b.co',
        inviteLinkId: 'link-1',
      });

      const out = await service.consumeMagicLink({
        token: 't',
        ip: 'ip',
        userAgent: null,
        requestId: 'r1',
      });

      expect(out.next).toBe('/d/fam');
      expect(invites.recordJoin).toHaveBeenCalledWith(res, {
        userId: user.id,
        requestId: 'r1',
        via: 'sign_in',
      });
    });
  });

  describe('registration gate (D222, D241)', () => {
    const request = { email: 'New@Example.test', ip: '1.2.3.4', requestId: 'req-1' };

    it('records sent with the user id for an existing user', async () => {
      await service.requestMagicLink(request);
      await capture.flush();
      expect(expectDecision(capture.lines, 'auth.magic_link', { outcome: 'sent' })).toMatchObject({
        userId: 'u1',
        requestId: 'req-1',
        emailHash: expect.any(String),
        ipHash: expect.any(String),
      });
    });

    it('lists an unknown email in waitlist mode instead of sending a link', async () => {
      usersService.findExisting.mockResolvedValue(null);

      await expect(service.requestMagicLink(request)).resolves.toBeUndefined();

      expect(waitlist.join).toHaveBeenCalledWith({
        email: 'new@example.test',
        kind: 'other',
        source: 'sign_in',
        ip: '1.2.3.4',
        skipRateLimits: true,
        requestId: 'req-1',
      });
      expect(magicLinks.create).not.toHaveBeenCalled();
      expect(mailer.send).not.toHaveBeenCalled();
      await capture.flush();
      expectDecision(capture.lines, 'auth.magic_link', { outcome: 'waitlisted' });
      expect(JSON.stringify(capture.lines)).not.toContain('example.test');
      expect(JSON.stringify(capture.lines)).not.toContain('1.2.3.4');
    });

    it('propagates waitlist errors', async () => {
      usersService.findExisting.mockResolvedValue(null);
      waitlist.join.mockRejectedValue(new Error('db down'));
      await expect(service.requestMagicLink(request)).rejects.toThrow('db down');
    });

    it('sends a link to an unknown email in open mode', async () => {
      service = build('open');
      usersService.findExisting.mockResolvedValue(null);

      await service.requestMagicLink(request);

      expect(waitlist.join).not.toHaveBeenCalled();
      expect(magicLinks.create).toHaveBeenCalledTimes(1);
      await capture.flush();
      const line = expectDecision(capture.lines, 'auth.magic_link', { outcome: 'sent' });
      expect(line.userId).toBeUndefined();
    });

    it.each([
      ['per_email', 0],
      ['per_ip', 1],
    ] as const)('records refused %s and throws 429', async (reason, refusedCall) => {
      for (let i = 0; i < refusedCall; i++) {
        rateLimits.check.mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 60 });
      }
      rateLimits.check.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 42 });

      const err = await service.requestMagicLink(request).catch((e) => e);

      expect(err).toBeInstanceOf(HttpError);
      expect(err.status).toBe(429);
      expect(usersService.findExisting).not.toHaveBeenCalled();
      await capture.flush();
      const line = expectDecision(capture.lines, 'auth.magic_link', { outcome: 'refused', reason });
      expect(line.level).toBe('warn');
    });

    it('fails a sign-in link for an email without a user as closed', async () => {
      magicLinks.consume.mockResolvedValue({ purpose: 'sign_in', email: 'n@example.test' });
      usersService.findExisting.mockResolvedValue(null);
      usersService.register.mockRejectedValue(new RegistrationClosed());

      const err = await service
        .consumeMagicLink({ token: 't', ip: 'ip', userAgent: null, requestId: 'req-1' })
        .catch((e) => e);

      expect(err).toBeInstanceOf(MagicLinkFailure);
      expect(err.reason).toBe('closed');
      expect(usersService.register).toHaveBeenCalledWith('n@example.test', 'open_sign_in', {
        requestId: 'req-1',
      });
      expect(sessions.create).not.toHaveBeenCalled();
      await capture.flush();
      const line = expectDecision(capture.lines, 'auth.callback', {
        outcome: 'failed',
        reason: 'closed',
      });
      expect(line).toMatchObject({ level: 'warn', ipHash: expect.any(String) });
    });

    it('registers a new user through a sign-in link in open mode', async () => {
      service = build('open');
      const created = { ...user, id: 'u2' };
      magicLinks.consume.mockResolvedValue({ purpose: 'sign_in', email: 'n@example.test' });
      usersService.findExisting.mockResolvedValue(null);
      usersService.register.mockResolvedValue({ user: created, created: true });

      const result = await service.consumeMagicLink({
        token: 't',
        ip: 'ip',
        userAgent: null,
        requestId: 'req-1',
      });

      expect(result.user).toBe(created);
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.callback', { outcome: 'signed_in' }),
      ).toMatchObject({ userId: 'u2', created: true });
    });

    it('signs an existing user in without registering', async () => {
      magicLinks.consume.mockResolvedValue({ purpose: 'sign_in', email: 'a@b.co' });

      await service.consumeMagicLink({ token: 't', ip: 'ip', userAgent: null, requestId: 'r' });

      expect(usersService.register).not.toHaveBeenCalled();
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.callback', { outcome: 'signed_in' }),
      ).toMatchObject({ userId: 'u1', created: false });
    });

    it.each(['invalid', 'used', 'expired'] as const)(
      'records failed %s for an unusable link',
      async (reason) => {
        magicLinks.consume.mockResolvedValue(null);
        magicLinks.findByTokenHash.mockResolvedValue(
          reason === 'invalid' ? null : { usedAt: reason === 'used' ? NOW : null },
        );

        await service
          .consumeMagicLink({ token: 't', ip: 'ip', userAgent: null, requestId: 'r' })
          .catch(() => undefined);

        await capture.flush();
        expectDecision(capture.lines, 'auth.callback', { outcome: 'failed', reason });
      },
    );
  });

  describe('finishGoogle (058)', () => {
    const input = {
      ip: '203.0.113.9',
      userAgent: null,
      requestId: 'r1',
      cookieState: 'st',
      state: 'st',
      code: 'c',
      error: undefined,
    };

    it('checks the cookie, consumes the attempt, calls Google with no transaction, then one transaction', async () => {
      const out = await service.finishGoogle(input);

      expect(order).toEqual(['consume', 'exchange', 'transaction']);
      expect(googleSignIns.consumeAttempt).toHaveBeenCalledWith(hashToken('st'), expect.any(Date));
      expect(google.linkIdentity).toHaveBeenCalledWith('u1', 'sub-1');
      expect(sessions.create).toHaveBeenCalledTimes(1);
      expect(out).toMatchObject({ token: expect.any(String), next: '/d/x', created: false });
    });

    it('records hashes only', async () => {
      await service.finishGoogle(input);

      const line = expectDecision(capture.lines, 'auth.google_callback', {
        outcome: 'signed_in',
      });
      expect(line).toMatchObject({ userId: 'u1', identity: 'linked' });
      const text = JSON.stringify(capture.lines);
      expect(text).not.toContain('203.0.113.9');
      expect(text).not.toContain('a@b.co');
      expect(text).not.toContain('sub-1');
    });

    it('consumes nothing when the cookie differs', async () => {
      await expect(service.finishGoogle({ ...input, cookieState: 'other' })).rejects.toMatchObject({
        reason: 'state_mismatch',
        errorReason: 'google_failed',
      });
      expect(googleSignIns.consumeAttempt).not.toHaveBeenCalled();
      expect(order).toEqual([]);
    });

    it('refuses an unknown or used attempt before calling Google', async () => {
      googleSignIns.consumeAttempt.mockResolvedValue(null);
      await expect(service.finishGoogle(input)).rejects.toMatchObject({ reason: 'replayed' });
      expect(googleClient.exchangeCode).not.toHaveBeenCalled();
    });

    it('refuses an unverified address without opening a transaction', async () => {
      googleClient.exchangeCode.mockResolvedValue(idToken({ email_verified: false }));
      await expect(service.finishGoogle(input)).rejects.toMatchObject({
        reason: 'unverified',
        errorReason: 'google_unverified',
      });
      expect(transaction).not.toHaveBeenCalled();
      expectDecision(capture.lines, 'auth.google_callback', {
        outcome: 'failed',
        reason: 'unverified',
      });
    });

    it('signs in by sub and flags an address that belongs to another account', async () => {
      google.findIdentityBySubject.mockResolvedValue({ identity: { userId: 'u1' } });
      usersService.findExisting.mockResolvedValue({ ...user, id: 'u2' });
      users.findById.mockResolvedValue({ ...user, email: 'old@b.co' });

      await service.finishGoogle(input);

      expect(google.linkIdentity).not.toHaveBeenCalled();
      expectDecision(capture.lines, 'auth.google_callback', { outcome: 'signed_in' });
      expect(capture.lines.at(-1)).toMatchObject({ identity: 'mismatch' });
    });

    it('refuses a user that already has another identity', async () => {
      google.findIdentityByUser.mockResolvedValue({ subject: 'other' });
      await expect(service.finishGoogle(input)).rejects.toMatchObject({
        reason: 'identity_conflict',
      });
      expect(sessions.create).not.toHaveBeenCalled();
    });

    it('registers an address with no account through the google method', async () => {
      usersService.findExisting.mockResolvedValue(null);
      await service.finishGoogle(input);
      expect(usersService.register).toHaveBeenCalledWith('a@b.co', 'open_sign_in', {
        requestId: expect.any(String),
        method: 'google',
      });
    });

    it('maps a cancel to google_cancelled without consuming the attempt', async () => {
      await expect(
        service.finishGoogle({ ...input, code: undefined, error: 'access_denied' }),
      ).rejects.toMatchObject({ reason: 'denied', errorReason: 'google_cancelled' });
      expect(googleSignIns.consumeAttempt).not.toHaveBeenCalled();
    });
  });

  describe('startGoogle (058)', () => {
    const input = { ip: '203.0.113.9', requestId: 'r1' };

    it('stores a hashed state and returns the raw state for the cookie', async () => {
      const { url, state } = await service.startGoogle({ ...input, next: '/d/x' });

      expect(url).toBe('https://g.test/authorize');
      const [attempt] = googleSignIns.createAttempt.mock.calls[0];
      expect(attempt).toMatchObject({ stateHash: hashToken(state), next: '/d/x' });
      expectDecision(capture.lines, 'auth.google_start', { outcome: 'started' });
    });

    it('stores the link id and next=/join for a waiting invite, without the token in the decision', async () => {
      const { url } = await service.startGoogle({ ...input, invite: 'tok-secret' });

      expect(invites.findWaiting).toHaveBeenCalledWith('tok-secret');
      expect(googleSignIns.createAttempt.mock.calls[0][0]).toMatchObject({
        next: '/join?t=tok-secret',
        inviteLinkId: 'link-1',
      });
      expect(url).not.toContain('tok-secret');
      expectDecision(capture.lines, 'auth.google_start', { outcome: 'started', linkId: 'link-1' });
      expect(JSON.stringify(capture.lines)).not.toContain('tok-secret');
    });

    it('proceeds as an ordinary sign-in, with no link id, when the invite no longer waits', async () => {
      invites.findWaiting.mockResolvedValue(null);
      await service.startGoogle({ ...input, invite: 'tok-secret' });

      const [attempt] = googleSignIns.createAttempt.mock.calls[0];
      expect(attempt.inviteLinkId).toBeUndefined();
      expect(JSON.stringify(capture.lines)).not.toContain('tok-secret');
    });

    it('refuses over the per-IP limit', async () => {
      rateLimits.check.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
      await expect(service.startGoogle(input)).rejects.toMatchObject({
        reason: 'per_ip',
        errorReason: 'google_failed',
      });
      expect(googleSignIns.createAttempt).not.toHaveBeenCalled();
      expectDecision(capture.lines, 'auth.google_start', { outcome: 'refused', reason: 'per_ip' });
    });

    it('records provider_error, without a token, when discovery fails', async () => {
      googleClient.authorizeUrl.mockRejectedValue(new Error('discovery down'));
      await expect(service.startGoogle(input)).rejects.toMatchObject({
        reason: 'provider_error',
        errorReason: 'google_failed',
      });
      expect(googleSignIns.createAttempt).not.toHaveBeenCalled();
      expectDecision(capture.lines, 'auth.google_start', {
        outcome: 'refused',
        reason: 'provider_error',
      });
      expect(JSON.stringify(capture.lines)).not.toContain(input.ip);
    });

    it('refuses when Google is off', async () => {
      googleClient = undefined;
      await expect(build('waitlist').startGoogle(input)).rejects.toMatchObject({
        errorReason: 'google_off',
      });
    });
  });
});
