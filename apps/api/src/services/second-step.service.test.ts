import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PASSKEYS_PER_PERSON_MAX,
  RECOVERY_CODES_COUNT,
  SECOND_STEP_FRESH_MINUTES,
  SECOND_STEP_TRIES_PER_HOUR,
} from '@gobbit/shared';
import { captureLogger, expectDecision } from '../../test/capture-logger';
import { decisionLogger } from '../lib/decision-event';
import type { MailMessage } from '../mail/mailer';
import { hashRecoveryCode } from '../second-step/recovery-codes';
import { openSealed } from '../second-step/seal';
import { base32, totpCode } from '../second-step/totp';
import { SECOND_STEP_DECISION_LEVELS, type SecondStepDecisions } from './second-step.events';
import { createSecondStepService } from './second-step.service';

const SERVER_KEY = 's'.repeat(32);
const NOW = new Date('2027-01-01T12:00:00Z');
const EMAIL = 'person@example.test';
const REFUSED = { status: 422, type: '/problems/second-step-refused' };
const NOT_FRESH = {
  status: 403,
  type: '/problems/second-step-required',
  extensions: { reason: 'not_fresh' },
};

const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);
const appCode = (key: Buffer) => totpCode(key, Math.floor(Date.now() / 30_000));
/** A code none of the three accepted steps produces. */
const wrongCode = (key: Buffer) => {
  const step = Math.floor(Date.now() / 30_000);
  const right = [step - 1, step, step + 1].map((s) => totpCode(key, s));
  return ['000000', '000001', '000002', '000003'].find((c) => !right.includes(c))!;
};

describe('second-step.service method changes', () => {
  let capture: ReturnType<typeof captureLogger>;
  let app: {
    keySealed: string;
    confirmedAt: Date | null;
    lastStep: number | null;
    wrongInARow: number;
  } | null;
  let keys: { id: string; userId: string; credentialId: string }[];
  let codeHashes: string[];
  let devices: number;
  let challenge: { purpose: string; challenge: string; expiresAt: Date } | null;
  let sent: MailMessage[];
  let inTransaction: boolean;
  /** Never to appear in a log line. */
  let secrets: string[];
  const markSessionPassed = vi.fn();
  const endConfirmations = vi.fn();
  const check = vi.fn();
  const send = vi.fn();
  const verifyRegistration = vi.fn();

  const repo = {
    lockUser: async () => {},
    findApp: async () => app,
    startApp: async (_u: string, keySealed: string) => {
      if (app?.confirmedAt) return false;
      app = { keySealed, confirmedAt: null, lastStep: null, wrongInARow: 0 };
      return true;
    },
    confirmApp: async (_u: string, step: number, now: Date) => {
      if (!app || app.confirmedAt) return false;
      app.confirmedAt = now;
      app.lastStep = step;
      return true;
    },
    deleteApp: async () => {
      const had = app !== null;
      app = null;
      return had;
    },
    listPasskeys: async () => [...keys],
    addPasskey: async (v: { userId: string; credentialId: string }) => {
      const row = { id: `pk${keys.length + 1}`, ...v };
      keys.push(row);
      return row;
    },
    deletePasskey: async (_u: string, id: string) => {
      const before = keys.length;
      keys = keys.filter((k) => k.id !== id);
      return keys.length < before;
    },
    replaceRecoveryCodes: async (_u: string, hashes: string[]) => {
      codeHashes = hashes;
    },
    deleteRecoveryCodes: async () => {
      codeHashes = [];
    },
    countRecoveryCodesLeft: async () => codeHashes.length,
    deleteDevicesForUser: async () => {
      const n = devices;
      devices = 0;
      return n;
    },
    putChallenge: async (v: { purpose: string; challenge: string; expiresAt: Date }) => {
      challenge = v;
    },
    takeChallenge: async (_s: string, purpose: string, now: Date) => {
      const c = challenge;
      challenge = null;
      return c && c.purpose === purpose && c.expiresAt > now ? c.challenge : null;
    },
  };

  const service = () =>
    createSecondStepService({
      env: { SECOND_STEP_KEY: SERVER_KEY },
      transaction: async (_email, fn) => {
        inTransaction = true;
        try {
          return await fn({ repo: repo as never, markSessionPassed, endConfirmations });
        } finally {
          inTransaction = false;
        }
      },
      rateLimits: { check },
      passkeys: {
        registrationOptions: async () => ({ challenge: 'the-challenge' }),
        verifyRegistration,
      },
      mailer: { send },
      decisions: decisionLogger<SecondStepDecisions>('second-step', {
        parent: capture.logger,
        levels: SECOND_STEP_DECISION_LEVELS,
      }),
    });

  const actor = (secondStepAt: Date | null = NOW) => ({
    userId: 'u1',
    sessionId: 's1',
    email: EMAIL,
    secondStepAt,
    requestId: 'r1',
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    vi.clearAllMocks();
    capture = captureLogger();
    app = null;
    keys = [];
    codeHashes = [];
    devices = 0;
    challenge = null;
    sent = [];
    inTransaction = false;
    secrets = [EMAIL, SERVER_KEY];
    check.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    send.mockImplementation(async (msg: MailMessage) => {
      expect(inTransaction).toBe(false);
      sent.push(msg);
    });
    let n = 0;
    verifyRegistration.mockImplementation(async () => ({
      credentialId: `credential-${++n}`,
      publicKey: Buffer.from('public'),
      signCount: 0,
      transports: [],
    }));
  });

  afterEach(async () => {
    vi.useRealTimers();
    await capture.flush();
    const all = JSON.stringify(capture.lines);
    for (const secret of secrets) expect(all).not.toContain(secret);
  });

  /** Puts an unconfirmed app in place and returns its key. */
  async function start(by = actor()) {
    const setup = await service().startApp(by);
    const key = openSealed(app!.keySealed, 'u1', SERVER_KEY)!;
    expect(setup.key).toBe(base32(key));
    expect(setup.uri).toMatch(/^otpauth:\/\/totp\//);
    secrets.push(setup.key, app!.keySealed);
    return key;
  }

  async function confirm(key: Buffer, by = actor()) {
    const code = appCode(key);
    secrets.push(`"${code}"`);
    const result = await service().confirmApp(by, code);
    secrets.push(...(result.recoveryCodes ?? []));
    return result;
  }

  async function addApp(by = actor()) {
    return confirm(await start(by), by);
  }

  async function addPasskey(by = actor()) {
    await service().passkeyOptions(by);
    const result = await service().addPasskey(by, { id: 'credential' });
    secrets.push(...(result.recoveryCodes ?? []));
    return result;
  }

  async function decision(outcome: string, reason?: string) {
    await capture.flush();
    const line = expectDecision(capture.lines, 'auth.second_step_change', { outcome, reason });
    expect(line).toMatchObject({
      requestId: 'r1',
      userId: 'u1',
      level: outcome === 'refused' ? 'warn' : 'info',
    });
    // Accountability: the devices-forgotten row carries no session
    if (outcome !== 'devices_forgotten') expect(line.sessionId).toBe('s1');
    return line;
  }

  const recorded = async (outcome: string) => {
    await capture.flush();
    return capture.lines.filter(
      (l) => l.event === 'auth.second_step_change' && l.outcome === outcome,
    );
  };

  describe('adding', () => {
    it('adds an app as the first method: codes, session passed, event, mail', async () => {
      const { recoveryCodes } = await addApp(actor(null));

      expect(recoveryCodes).toHaveLength(RECOVERY_CODES_COUNT);
      expect(codeHashes).toEqual(recoveryCodes!.map(hashRecoveryCode));
      expect(markSessionPassed).toHaveBeenCalledWith('s1', NOW);
      await decision('app_added');
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ to: EMAIL, kind: 'other' });
      const mail = JSON.stringify(sent[0]);
      for (const code of recoveryCodes!) expect(mail).not.toContain(code);
      expect(mail).not.toContain(secrets[2]); // the app key
    });

    it('adds a passkey as the first method', async () => {
      const { recoveryCodes } = await addPasskey(actor(null));

      expect(recoveryCodes).toHaveLength(RECOVERY_CODES_COUNT);
      expect(verifyRegistration).toHaveBeenCalledWith(
        expect.objectContaining({ challenge: 'the-challenge' }),
      );
      expect(markSessionPassed).toHaveBeenCalledWith('s1', NOW);
      await decision('passkey_added');
      expect(sent).toHaveLength(1);
    });

    it('gives no new codes for a second method', async () => {
      await addApp(actor(null));
      const hashes = codeHashes;

      await expect(addPasskey()).resolves.toEqual({ recoveryCodes: null });
      expect(codeHashes).toEqual(hashes);
      expect(sent).toHaveLength(2);
    });

    it('refuses a wrong code and turns nothing on', async () => {
      const key = await start();

      const code = wrongCode(key);
      secrets.push(`"${code}"`);

      await expect(service().confirmApp(actor(), code)).rejects.toMatchObject(REFUSED);
      await decision('refused', 'wrong_code');
      expect(app!.confirmedAt).toBeNull();
      expect(codeHashes).toEqual([]);
      expect(sent).toEqual([]);
    });

    it('refuses to confirm without a setup', async () => {
      secrets.push('"123456"');
      await expect(service().confirmApp(actor(), '123456')).rejects.toMatchObject({
        status: 409,
      });
      await decision('refused', 'no_setup');
    });

    it('counts confirmations against the hourly limit', async () => {
      const key = await start();
      expect(check).not.toHaveBeenCalled();
      check.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });

      await expect(service().confirmApp(actor(), appCode(key))).rejects.toMatchObject({
        status: 429,
      });
      expect(check).toHaveBeenCalledWith(expect.any(String), SECOND_STEP_TRIES_PER_HOUR);
      await decision('refused', 'per_person');
      expect(app!.confirmedAt).toBeNull();
    });

    it('refuses a second app', async () => {
      await addApp();

      await expect(service().startApp(actor())).rejects.toMatchObject({ status: 409 });
      await decision('refused', 'already_set_up');
    });

    it('refuses a passkey answer with no prompt', async () => {
      await expect(service().addPasskey(actor(), { id: 'c' })).rejects.toMatchObject(REFUSED);
      await decision('refused', 'no_prompt');
      expect(keys).toEqual([]);
    });

    it('refuses a passkey answer after the prompt expired', async () => {
      await service().passkeyOptions(actor());
      vi.setSystemTime(new Date(NOW.getTime() + 6 * 60_000));

      await expect(service().addPasskey(actor(), { id: 'c' })).rejects.toMatchObject(REFUSED);
      await decision('refused', 'no_prompt');
    });

    it('refuses a passkey answer that does not verify', async () => {
      verifyRegistration.mockResolvedValue(null);

      await expect(addPasskey()).rejects.toMatchObject(REFUSED);
      await decision('refused', 'bad_passkey');
      expect(keys).toEqual([]);
      expect(sent).toEqual([]);
    });

    it('refuses a prompt for an eleventh passkey', async () => {
      for (let i = 0; i < PASSKEYS_PER_PERSON_MAX; i++) await addPasskey();

      await expect(service().passkeyOptions(actor())).rejects.toMatchObject({ status: 409 });
      await decision('refused', 'too_many');
    });

    it('refuses an eleventh passkey when the tenth landed after the prompt', async () => {
      for (let i = 0; i < PASSKEYS_PER_PERSON_MAX - 1; i++) await addPasskey();
      await service().passkeyOptions(actor());
      keys.push({ id: 'parallel', userId: 'u1', credentialId: 'parallel' });

      await expect(service().addPasskey(actor(), { id: 'c' })).rejects.toMatchObject({
        status: 409,
      });
      await decision('refused', 'too_many');
      expect(keys).toHaveLength(PASSKEYS_PER_PERSON_MAX);
    });
  });

  describe('removing and replacing', () => {
    beforeEach(async () => {
      await addApp();
      await addPasskey();
      sent = [];
      markSessionPassed.mockClear();
    });

    it('removes a method that is not the last and forgets the devices', async () => {
      devices = 2;

      await service().removeApp(actor());

      expect(await decision('app_removed')).toMatchObject({ devicesForgotten: 2 });
      expect(devices).toBe(0);
      expect(await recorded('turned_off')).toEqual([]);
      expect(await recorded('devices_forgotten')).toEqual([]);
      expect(endConfirmations).not.toHaveBeenCalled();
      expect(codeHashes).toHaveLength(RECOVERY_CODES_COUNT);
      expect(sent).toHaveLength(1);
    });

    it('turns the second step off with the last method', async () => {
      await service().removeApp(actor());
      devices = 1;

      await service().removePasskey(actor(), 'pk1');

      expect(await decision('passkey_removed')).toMatchObject({ devicesForgotten: 1 });
      await decision('turned_off');
      expect(codeHashes).toEqual([]);
      expect(endConfirmations).toHaveBeenCalledWith('u1', NOW);
      expect(sent).toHaveLength(2);
    });

    it('does not count an unfinished app setup as a method', async () => {
      await service().removeApp(actor());
      await start();

      await service().removePasskey(actor(), 'pk1');

      await decision('turned_off');
    });

    it('says 404 for a method that is not there', async () => {
      await service().removeApp(actor());
      sent = [];

      await expect(service().removeApp(actor())).rejects.toMatchObject({ status: 404 });
      await expect(service().removePasskey(actor(), 'other')).rejects.toMatchObject({
        status: 404,
      });
      expect(sent).toEqual([]);
    });

    it('replaces the recovery codes', async () => {
      const old = codeHashes;

      const { recoveryCodes } = await service().replaceRecoveryCodes(actor());
      secrets.push(...recoveryCodes);

      expect(codeHashes).toEqual(recoveryCodes.map(hashRecoveryCode));
      expect(codeHashes).not.toEqual(old);
      await decision('codes_replaced');
      expect(sent).toHaveLength(1);
      for (const code of recoveryCodes) expect(JSON.stringify(sent[0])).not.toContain(code);
    });

    it('keeps the change when the mail fails', async () => {
      send.mockRejectedValue(new Error('provider down'));

      await expect(service().removeApp(actor())).resolves.not.toThrow();
      expect(app).toBeNull();
      const replaced = await service().replaceRecoveryCodes(actor());
      secrets.push(...replaced.recoveryCodes);
      await expect(service().removePasskey(actor(), 'pk1')).resolves.not.toThrow();
      expect(keys).toEqual([]);
      await expect(addApp()).resolves.toBeDefined();
      expect(app!.confirmedAt).not.toBeNull();
      await expect(addPasskey()).resolves.toBeDefined();
      expect(keys).toHaveLength(1);
    });
  });

  it('refuses recovery codes without a method', async () => {
    await expect(service().replaceRecoveryCodes(actor())).rejects.toMatchObject({ status: 409 });
    expect(codeHashes).toEqual([]);
  });

  describe('ten-minute rule', () => {
    const changes = {
      startApp: () => service().startApp(actor(old)),
      confirmApp: () => service().confirmApp(actor(old), '123456'),
      removeApp: () => service().removeApp(actor(old)),
      passkeyOptions: () => service().passkeyOptions(actor(old)),
      addPasskey: () => service().addPasskey(actor(old), { id: 'c' }),
      removePasskey: () => service().removePasskey(actor(old), 'pk1'),
      replaceRecoveryCodes: () => service().replaceRecoveryCodes(actor(old)),
    };
    const old = minutesAgo(SECOND_STEP_FRESH_MINUTES + 1);

    it.each(Object.keys(changes) as (keyof typeof changes)[])(
      '%s asks again when a method exists and the pass is old',
      async (name) => {
        await addPasskey();
        const before = { keys: [...keys], codeHashes, sent: sent.length };

        await expect(changes[name]()).rejects.toMatchObject(NOT_FRESH);

        expect({ keys, codeHashes, sent: sent.length }).toEqual(before);
        expect(app).toBeNull();
      },
    );

    it('asks a pending session too', async () => {
      await addPasskey();

      await expect(service().startApp(actor(null))).rejects.toMatchObject(NOT_FRESH);
    });

    it('allows a pass just inside ten minutes', async () => {
      await addPasskey();

      await expect(
        service().startApp(actor(minutesAgo(SECOND_STEP_FRESH_MINUTES - 1))),
      ).resolves.toBeDefined();
    });

    it('does not ask a person without a method, however old the session', async () => {
      await expect(addApp(actor(null))).resolves.toBeDefined();
      app = null;
      await expect(addPasskey(actor(old))).resolves.toBeDefined();
    });
  });

  describe('forgetting devices on request', () => {
    it('records how many, needs no fresh step and changes no method', async () => {
      await addPasskey();
      sent = [];
      devices = 3;

      await service().forgetDevices(actor(minutesAgo(60)));

      expect(await decision('devices_forgotten', 'asked')).toMatchObject({ devicesForgotten: 3 });
      expect(devices).toBe(0);
      expect(keys).toHaveLength(1);
      expect(endConfirmations).not.toHaveBeenCalled();
    });

    it('records nothing when there were none', async () => {
      await service().forgetDevices(actor());

      expect(await recorded('devices_forgotten')).toEqual([]);
    });
  });
});
