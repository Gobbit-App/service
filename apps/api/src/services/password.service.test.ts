import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RATE_PASSWORD_PER_IDENTIFIER } from '@gobbit/shared';
import { captureLogger, expectDecision } from '../../test/capture-logger';
import { verifyDummy, verifyPassword } from '../auth/password-hash';
import { decisionLogger } from '../lib/decision-event';
import { createLogHash } from '../lib/log-hash';
import { rateKeys } from '../lib/rate-window';
import { AUTH_DECISION_LEVELS, type AuthDecisions } from './auth.events';
import { createPasswordService, type PasswordSignInRepos } from './password.service';

vi.mock('../auth/password-hash', () => ({
  verifyPassword: vi.fn(),
  verifyDummy: vi.fn(async () => false),
}));

const logHash = createLogHash('k'.repeat(32));
const HASH = 'stored-hash';
const open = { id: 'u1', closed: false };

describe('password.service signIn', () => {
  let capture: ReturnType<typeof captureLogger>;
  let found: { id: string; closed: boolean } | null;
  let stored: { passwordHash: string } | null;
  let tx: { credential: { passwordHash: string } | null; live: boolean };
  let refusedKeys: string[];
  const check = vi.fn();
  const create = vi.fn();
  const findForSignIn = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    capture = captureLogger();
    found = open;
    stored = { passwordHash: HASH };
    tx = { credential: { passwordHash: HASH }, live: true };
    refusedKeys = [];
    check.mockImplementation(async (key: string) => ({
      allowed: !refusedKeys.includes(key),
      retryAfterSeconds: 60,
    }));
    findForSignIn.mockImplementation(async () => found);
    create.mockResolvedValue({ token: 'session-token' });
    vi.mocked(verifyPassword).mockImplementation(async (_s, p) => p === 'right password');
  });

  const signIn = (identifier = 'Person@Example.test', password = 'right password') =>
    createPasswordService({
      env: { CALLBACK_PER_IP_PER_HOUR: 30 },
      users: { findForSignIn },
      credentials: { findByUserId: async () => stored as never },
      rateLimits: { check },
      transaction: (fn) =>
        fn({
          credentials: { findForUpdate: async () => tx.credential },
          users: { lockLive: async () => tx.live },
          sessions: {},
        } as unknown as PasswordSignInRepos),
      openSession: create,
      logHash,
      decisions: decisionLogger<AuthDecisions>('auth', {
        parent: capture.logger,
        levels: AUTH_DECISION_LEVELS,
      }),
    }).signIn({ identifier, password, ip: '10.0.0.1', userAgent: null, requestId: 'r1' });

  const verifications = () =>
    vi.mocked(verifyPassword).mock.calls.length + vi.mocked(verifyDummy).mock.calls.length;

  async function decision(expected: Parameters<typeof expectDecision>[2]) {
    await capture.flush();
    const line = expectDecision(capture.lines, 'auth.password_sign_in', expected);
    expect(line).toMatchObject({
      requestId: 'r1',
      ipHash: logHash('ip', '10.0.0.1'),
      identifierHash: expect.stringMatching(/^[0-9a-f]{16}$/),
    });
    const all = JSON.stringify(capture.lines).toLowerCase();
    for (const secret of ['right password', 'wrong password', 'person@example.test', '10.0.0.1']) {
      expect(all).not.toContain(secret);
    }
    return line;
  }

  const refused = { status: 401, type: '/problems/sign-in-refused' };

  it('signs in with one verification and records it', async () => {
    await expect(signIn()).resolves.toEqual({ token: 'session-token' });
    expect(verifications()).toBe(1);
    expect(findForSignIn).toHaveBeenCalledWith('email', 'person@example.test');
    const line = await decision({ outcome: 'signed_in' });
    expect(line).toMatchObject({ by: 'email', userId: 'u1' });
  });

  it('looks a username up as a username', async () => {
    await signIn(' Some.One ');
    expect(findForSignIn).toHaveBeenCalledWith('username', 'some.one');
    expect(await decision({ outcome: 'signed_in' })).toMatchObject({ by: 'username' });
  });

  it.each([
    ['unknown', () => (found = null), undefined],
    ['closed', () => (found = { id: 'u1', closed: true }), 'u1'],
    ['no_password', () => (stored = null), 'u1'],
    ['wrong_password', () => {}, 'u1'],
  ])('%s: the same 401 after one verification', async (reason, arrange, userId) => {
    arrange();
    await expect(signIn(undefined, 'wrong password')).rejects.toMatchObject(refused);
    expect(verifications()).toBe(1);
    expect(create).not.toHaveBeenCalled();
    const line = await decision({ outcome: 'refused', reason });
    expect(line.userId).toBe(userId);
  });

  it.each([
    ['the hash was replaced', () => (tx.credential = { passwordHash: 'other' })],
    ['the credential is gone', () => (tx.credential = null)],
    ['the account was closed', () => (tx.live = false)],
  ])('refuses as changed when %s after verifying', async (_name, arrange) => {
    arrange();
    await expect(signIn()).rejects.toMatchObject(refused);
    expect(create).not.toHaveBeenCalled();
    const line = await decision({ outcome: 'refused', reason: 'changed' });
    expect(line.userId).toBe('u1');
  });

  it('checks the IP limit first and then leaves the identifier count alone', async () => {
    refusedKeys = [rateKeys.passwordSignInIp('10.0.0.1')];
    await expect(signIn()).rejects.toMatchObject({ status: 429, headers: { 'Retry-After': '60' } });
    expect(check).toHaveBeenCalledTimes(1);
    expect(verifications()).toBe(0);
    expect(findForSignIn).not.toHaveBeenCalled();
    await decision({ outcome: 'refused', reason: 'per_ip' });
  });

  it('refuses over the identifier limit without verifying', async () => {
    const key = rateKeys.passwordSignInIdentifier(logHash('email', 'person@example.test'));
    refusedKeys = [key];
    await expect(signIn()).rejects.toMatchObject({ status: 429 });
    expect(check).toHaveBeenLastCalledWith(key, RATE_PASSWORD_PER_IDENTIFIER);
    expect(verifications()).toBe(0);
    await decision({ outcome: 'refused', reason: 'per_identifier' });
  });

  it('counts other letter case and surrounding spaces together', async () => {
    await signIn('person@example.test');
    await signIn('  PERSON@Example.TEST  ');
    const identifierKeys = check.mock.calls.map((c) => c[0]).filter((k) => k.includes(':id:'));
    expect(identifierKeys).toHaveLength(2);
    expect(new Set(identifierKeys).size).toBe(1);
  });
});
