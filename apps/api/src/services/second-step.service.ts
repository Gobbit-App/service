import { randomBytes } from 'node:crypto';
import {
  PASSKEY_PROMPT_MINUTES,
  PASSKEYS_PER_PERSON_MAX,
  REMEMBER_DEVICE_DAYS,
  NOTHING_TO_RESET_PROBLEM,
  SECOND_STEP_APP_PAUSE_AFTER,
  SECOND_STEP_FRESH_MINUTES,
  SECOND_STEP_REFUSED_PROBLEM,
  SECOND_STEP_TRIES_PER_HOUR,
  type SecondStepStatus,
} from '@gobbit/shared';
import type { PlatformAdmins } from '../access/platform-admin';
import type { Env } from '../env';
import {
  conflict,
  HttpError,
  notFound,
  rateLimited,
  secondStepRequired,
  sessionInvalid,
  unprocessable,
} from '../errors/http-errors';
import type { DecisionLogger } from '../lib/decision-event';
import { lineSink } from '../lib/logger';
import { rateKeys } from '../lib/rate-window';
import { generateToken, hashToken } from '../lib/tokens';
import { normalizeEmail } from './users.service';
import type { Mailer } from '../mail/mailer';
import { secondStepChangeEmail, type SecondStepChange } from '../mail/templates';
import type { SecondStepRepo } from '../repositories/second-step.repo';
import type { createPasskeys } from '../second-step/passkeys';
import { hashRecoveryCode, newRecoveryCodes } from '../second-step/recovery-codes';
import { openSealed, seal } from '../second-step/seal';
import { base32, checkTotp } from '../second-step/totp';
import type { SecondStepDecisions } from './second-step.events';
import type { RateLimitService } from './rate-limit.service';

const MINUTE_MS = 60_000;

/** The signed-in person behind a cookie session. */
export interface SecondStepActor {
  userId: string;
  sessionId: string;
  email: string;
  secondStepAt: Date | null;
  requestId: string;
  /** The address the session is bound to; null or absent is the main one. */
  domainId?: string | null;
}

export interface SecondStepTx {
  repo: SecondStepRepo;
  /** False when the session is revoked. */
  markSessionPassed(sessionId: string, at: Date): Promise<boolean>;
  /** Only a pending, live session; false otherwise. */
  markSessionRemembered(sessionId: string, at: Date): Promise<boolean>;
  sessionPassedAt(sessionId: string): Promise<Date | null>;
  /** The last method is gone: no session, share token or hand-off link stays confirmed. */
  endConfirmations(userId: string, now: Date): Promise<void>;
  /** The live account at the transaction's address, or null. */
  findUserId(): Promise<string | null>;
  /** Revokes every session and forgets every remembered device. */
  endSessions(userId: string, now: Date): Promise<{ sessions: number; devices: number }>;
  deletePushSubscriptions(userId: string): Promise<void>;
}

type ChangeReason = NonNullable<SecondStepDecisions['auth.second_step_change']['reason']>;
type Refusal = { refused: ChangeReason; retryAfter?: number };

type StepReason = NonNullable<SecondStepDecisions['auth.second_step']['reason']>;
type StepMethod = 'app' | 'recovery' | 'passkey';
type Attempt =
  | { passed: true; codesLeft: number; deviceToken: string | null }
  | { refused: StepReason; retryAfter?: number; paused?: boolean }
  | { unreadable: true };

/** What "Remember this device" needs from the request (D733). */
export interface RememberChoice {
  remember: boolean;
  /** The token in the browser's device cookie, if it sent one. */
  deviceToken?: string;
}

/** FR-012: one answer for every code that does not pass, whatever the reason. */
const stepRefusal = (method: StepMethod) =>
  unprocessable(
    method === 'passkey' ? 'That passkey did not work' : 'That code did not work',
    SECOND_STEP_REFUSED_PROBLEM,
  );

const REFUSALS = {
  wrong_code: () => unprocessable('That code did not work', SECOND_STEP_REFUSED_PROBLEM),
  bad_passkey: () => unprocessable('That passkey did not work', SECOND_STEP_REFUSED_PROBLEM),
  no_prompt: () => unprocessable('The passkey prompt expired', SECOND_STEP_REFUSED_PROBLEM),
  no_setup: () => conflict('Nothing is set up to do this with'),
  already_set_up: () => conflict('An authenticator app is already set up'),
  too_many: () => conflict(`At most ${PASSKEYS_PER_PERSON_MAX} passkeys`),
};

async function methodsOf(repo: SecondStepRepo, userId: string) {
  const app = await repo.findApp(userId);
  const keys = await repo.listPasskeys(userId);
  const confirmed = app?.confirmedAt ? app : null;
  return { app, confirmed, keys, any: confirmed !== null || keys.length > 0 };
}

export function createSecondStepService(deps: {
  env: Pick<Env, 'SECOND_STEP_KEY'>;
  now?: () => Date;
  /** Runs `fn` in one transaction holding the address lock `auth.service.consume` takes. */
  transaction<T>(email: string, fn: (tx: SecondStepTx) => Promise<T>): Promise<T>;
  rateLimits: Pick<RateLimitService, 'check'>;
  passkeys: {
    registrationOptions(
      input: Parameters<ReturnType<typeof createPasskeys>['registrationOptions']>[0],
    ): Promise<{ challenge: string }>;
    verifyRegistration: ReturnType<typeof createPasskeys>['verifyRegistration'];
    authenticationOptions(
      input: Parameters<ReturnType<typeof createPasskeys>['authenticationOptions']>[0],
    ): Promise<{ challenge: string }>;
    verifyAuthentication: ReturnType<typeof createPasskeys>['verifyAuthentication'];
  };
  mailer: Mailer;
  decisions: DecisionLogger<SecondStepDecisions>;
  platformAdmins?: Pick<PlatformAdmins, 'is'>;
  /** What the device shows beside the passkey; the address when absent. */
  usernameOf?: (userId: string) => Promise<string | null>;
}) {
  const { env, transaction, rateLimits, passkeys, mailer, decisions } = deps;
  const now = deps.now ?? (() => new Date());
  const log = lineSink('second-step');

  function record(
    actor: SecondStepActor,
    outcome: SecondStepDecisions['auth.second_step_change']['outcome'],
    fields: { reason?: ChangeReason; devicesForgotten?: number } = {},
  ) {
    const { requestId, userId, sessionId } = actor;
    decisions.record('auth.second_step_change', {
      outcome,
      requestId,
      userId,
      // forgetting devices is about the person, not this session (plan "Accountability")
      ...(outcome === 'devices_forgotten' ? {} : { sessionId }),
      ...fields,
    });
  }

  /** One transaction under the address lock and the user row lock (D727). */
  function underLock<R>(
    actor: Pick<SecondStepActor, 'userId' | 'email'>,
    fn: (tx: SecondStepTx) => Promise<R>,
  ): Promise<R> {
    return transaction(actor.email, async (tx) => {
      await tx.repo.lockUser(actor.userId);
      return fn(tx);
    });
  }

  /** One locked transaction; a refusal is returned so that what it used up stays used. */
  async function locked<R extends object>(
    actor: SecondStepActor,
    fn: (tx: SecondStepTx) => Promise<R>,
  ): Promise<Exclude<R, Refusal>> {
    const result = await underLock(actor, fn);
    if ('refused' in result && result.refused) return refuse(actor, result as unknown as Refusal);
    return result as Exclude<R, Refusal>;
  }

  function refuse(actor: SecondStepActor, { refused, retryAfter }: Refusal): never {
    record(actor, 'refused', { reason: refused });
    if (refused === 'per_person') throw rateLimited(retryAfter!);
    throw REFUSALS[refused as keyof typeof REFUSALS]();
  }

  function recordStep(
    actor: Pick<SecondStepActor, 'userId' | 'sessionId' | 'requestId'>,
    method: StepMethod | 'remembered_device',
    outcome: SecondStepDecisions['auth.second_step']['outcome'],
    fields: { reason?: StepReason; codesLeft?: number; remembered?: boolean } = {},
  ) {
    const { requestId, userId, sessionId } = actor;
    decisions.record('auth.second_step', {
      outcome,
      requestId,
      userId,
      sessionId,
      method,
      ...fields,
    });
  }

  /** Passes the session and, if asked, remembers the device, all in the caller's transaction. */
  async function passSession(
    tx: SecondStepTx,
    actor: SecondStepActor,
    method: StepMethod,
    { remember, deviceToken }: RememberChoice,
  ): Promise<Attempt> {
    const at = now();
    // Session first: an ending under way then finds the device to delete, or we write none (D733).
    if (!(await tx.markSessionPassed(actor.sessionId, at))) {
      recordStep(actor, method, 'refused', { reason: 'session_ended' });
      throw sessionInvalid(); // rolls back, so nothing is used up
    }
    let token: string | null = null;
    if (remember) {
      if (deviceToken) await tx.repo.deleteDevice(hashToken(deviceToken));
      token = generateToken();
      await tx.repo.addDevice({
        tokenHash: hashToken(token),
        userId: actor.userId,
        domainId: actor.domainId ?? null,
        passedAt: at,
        expiresAt: new Date(at.getTime() + REMEMBER_DEVICE_DAYS * 86_400_000),
      });
    }
    const codesLeft = await tx.repo.countRecoveryCodesLeft(actor.userId);
    return { passed: true, codesLeft, deviceToken: token };
  }

  /** After commit: the record, the mail, then the answer. */
  async function settle(actor: SecondStepActor, method: StepMethod, result: Attempt) {
    if ('unreadable' in result) {
      recordStep(actor, method, 'unreadable');
      throw stepRefusal(method);
    }
    if ('refused' in result) {
      recordStep(actor, method, 'refused', { reason: result.refused });
      if (result.paused) await mail(actor, 'app_paused');
      if (result.refused === 'per_person') throw rateLimited(result.retryAfter!);
      throw stepRefusal(method);
    }
    const { codesLeft, deviceToken } = result;
    recordStep(actor, method, 'passed', { codesLeft, remembered: deviceToken !== null });
    if (method === 'recovery') await mail(actor, 'recovery_used', { codesLeft });
    return { deviceToken };
  }

  async function tryAppCode(
    tx: SecondStepTx,
    actor: SecondStepActor,
    code: string,
    choice: RememberChoice,
  ): Promise<Attempt> {
    const { confirmed } = await methodsOf(tx.repo, actor.userId);
    if (!confirmed) return { refused: 'no_method' };
    if (confirmed.wrongInARow >= SECOND_STEP_APP_PAUSE_AFTER) return { refused: 'app_paused' };
    const key = openSealed(confirmed.keySealed, actor.userId, env.SECOND_STEP_KEY);
    if (!key) return { unreadable: true };
    const checked = checkTotp(key, code, confirmed.lastStep, now().getTime());
    if (!checked.ok) {
      if (checked.reason === 'replayed') return { refused: 'replayed' };
      const wrong = await tx.repo.countWrongCode(actor.userId);
      return { refused: 'wrong_code', paused: wrong === SECOND_STEP_APP_PAUSE_AFTER };
    }
    if (!(await tx.repo.acceptAppStep(actor.userId, checked.step, now()))) {
      return { refused: 'replayed' };
    }
    return passSession(tx, actor, 'app', choice);
  }

  async function tryRecoveryCode(
    tx: SecondStepTx,
    actor: SecondStepActor,
    code: string,
    choice: RememberChoice,
  ): Promise<Attempt> {
    if (!(await methodsOf(tx.repo, actor.userId)).any) return { refused: 'no_method' };
    if (!(await tx.repo.useRecoveryCode(actor.userId, hashRecoveryCode(code), now()))) {
      return { refused: 'recovery_unknown' };
    }
    await tx.repo.clearWrongCodes(actor.userId);
    return passSession(tx, actor, 'recovery', choice);
  }

  async function tryPasskey(
    tx: SecondStepTx,
    actor: SecondStepActor,
    credential: { id: string },
    choice: RememberChoice,
  ): Promise<Attempt> {
    if (!(await methodsOf(tx.repo, actor.userId)).any) return { refused: 'no_method' };
    const challenge = await tx.repo.takeChallenge(actor.sessionId, 'verify', now());
    if (!challenge) return { refused: 'no_prompt' };
    const passkey = await tx.repo.findPasskey(actor.userId, credential.id);
    const verified =
      passkey && (await passkeys.verifyAuthentication({ credential, challenge, passkey }));
    if (!verified || !(await tx.repo.usePasskey(passkey.id, verified.signCount, now()))) {
      return { refused: 'bad_passkey' };
    }
    await tx.repo.clearWrongCodes(actor.userId);
    return passSession(tx, actor, 'passkey', choice);
  }

  /** D727: with a method in place, a change needs a pass from the last ten minutes. */
  function requireFresh(actor: Pick<SecondStepActor, 'secondStepAt'>, hasMethod: boolean) {
    const at = actor.secondStepAt;
    if (!hasMethod) return;
    if (at && now().getTime() - at.getTime() <= SECOND_STEP_FRESH_MINUTES * MINUTE_MS) return;
    throw secondStepRequired('not_fresh');
  }

  /** After commit; a mail that cannot be sent never undoes the change (FR-007). */
  async function mail(
    actor: Pick<SecondStepActor, 'email' | 'requestId'>,
    change: SecondStepChange,
    extra: { first?: boolean; off?: boolean; codesLeft?: number } = {},
  ) {
    try {
      await mailer.send({
        kind: 'other',
        to: actor.email,
        requestId: actor.requestId,
        ...secondStepChangeEmail({ change, ...extra }),
      });
    } catch {
      // no error text: a provider's may quote the address; `mail.send` records the failure
      log('change mail failed');
    }
  }

  /** The first method passes this session and gets the recovery codes (FR-003). */
  async function saveFirst(tx: SecondStepTx, actor: SecondStepActor) {
    const codes = newRecoveryCodes();
    await tx.repo.replaceRecoveryCodes(actor.userId, codes.map(hashRecoveryCode));
    await tx.markSessionPassed(actor.sessionId, now());
    return codes;
  }

  async function added(
    actor: SecondStepActor,
    change: 'app_added' | 'passkey_added',
    recoveryCodes: string[] | null,
  ) {
    record(actor, change);
    await mail(actor, change, { first: recoveryCodes !== null });
    return { recoveryCodes };
  }

  async function remove(
    actor: SecondStepActor,
    change: 'app_removed' | 'passkey_removed',
    drop: (repo: SecondStepRepo, methods: Awaited<ReturnType<typeof methodsOf>>) => unknown,
  ): Promise<void> {
    const { devicesForgotten, off } = await locked(actor, async (tx) => {
      const before = await methodsOf(tx.repo, actor.userId);
      requireFresh(actor, before.any);
      if (!(await drop(tx.repo, before))) throw notFound('No such method');
      const devicesForgotten = await tx.repo.deleteDevicesForUser(actor.userId);
      const off = !(await methodsOf(tx.repo, actor.userId)).any;
      if (off) {
        await tx.repo.deleteRecoveryCodes(actor.userId);
        await tx.endConfirmations(actor.userId, now());
      }
      return { devicesForgotten, off };
    });
    record(actor, change, { devicesForgotten });
    if (off) record(actor, 'turned_off');
    await mail(actor, change, { off });
  }

  return {
    /** Which methods can pass the second step. */
    async methods(actor: SecondStepActor): Promise<{ app: boolean; passkey: boolean }> {
      return transaction(actor.email, async ({ repo }) => {
        const { confirmed, keys } = await methodsOf(repo, actor.userId);
        return { app: confirmed !== null, passkey: keys.length > 0 };
      });
    },

    /** An app or recovery code at sign-in (D722, D725, D726). */
    async verify(actor: SecondStepActor, code: string, choice: RememberChoice) {
      const isApp = /^\d{6}$/.test(code);
      // Counted on its own connection before the code is looked at (D726).
      const limit = await rateLimits.check(
        (isApp ? rateKeys.secondStepApp : rateKeys.secondStepRecovery)(actor.userId),
        SECOND_STEP_TRIES_PER_HOUR,
      );
      const method = isApp ? 'app' : 'recovery';
      const result = await underLock(actor, async (tx): Promise<Attempt> => {
        if (!limit.allowed) return { refused: 'per_person', retryAfter: limit.retryAfterSeconds };
        return (isApp ? tryAppCode : tryRecoveryCode)(tx, actor, code, choice);
      });
      return settle(actor, method, result);
    },

    async verifyPasskeyOptions(actor: SecondStepActor) {
      const options = await underLock(actor, async ({ repo }) => {
        const { keys } = await methodsOf(repo, actor.userId);
        if (keys.length === 0) return null;
        const options = await passkeys.authenticationOptions({ allow: keys });
        await repo.putChallenge({
          sessionId: actor.sessionId,
          purpose: 'verify',
          challenge: options.challenge,
          expiresAt: new Date(now().getTime() + PASSKEY_PROMPT_MINUTES * MINUTE_MS),
        });
        return options;
      });
      if (!options) {
        recordStep(actor, 'passkey', 'refused', { reason: 'no_method' });
        throw stepRefusal('passkey');
      }
      return options;
    },

    async verifyPasskey(
      actor: SecondStepActor,
      credential: { id: string },
      choice: RememberChoice,
    ) {
      const result = await underLock(actor, (tx) => tryPasskey(tx, actor, credential, choice));
      return settle(actor, 'passkey', result);
    },

    /**
     * D733: passes a pending cookie session that came with a remembered device. Answers the
     * session's time of the pass, or null when it stays pending.
     */
    async passRemembered(
      actor: Pick<SecondStepActor, 'userId' | 'sessionId' | 'email' | 'requestId' | 'domainId'>,
      deviceToken: string,
    ): Promise<Date | null> {
      const result = await underLock(actor, async (tx) => {
        const device = await tx.repo.findDevice({
          tokenHash: hashToken(deviceToken),
          userId: actor.userId,
          domainId: actor.domainId ?? null,
          now: now(),
        });
        if (!device || !(await methodsOf(tx.repo, actor.userId)).any) return null;
        if (await tx.markSessionRemembered(actor.sessionId, device.passedAt)) {
          const codesLeft = await tx.repo.countRecoveryCodesLeft(actor.userId);
          return { at: device.passedAt, codesLeft };
        }
        // a parallel request got there first, or the session has ended
        return { at: await tx.sessionPassedAt(actor.sessionId) };
      });
      if (result && 'codesLeft' in result) {
        recordStep(actor, 'remembered_device', 'passed', { codesLeft: result.codesLeft });
      }
      return result?.at ?? null;
    },

    async status(actor: SecondStepActor): Promise<SecondStepStatus> {
      // reads only: no user row lock
      return transaction(actor.email, async ({ repo }) => {
        const { confirmed, keys } = await methodsOf(repo, actor.userId);
        return {
          app: confirmed && {
            addedAt: confirmed.confirmedAt!.toISOString(),
            lastUsedAt: confirmed.lastUsedAt?.toISOString() ?? null,
            paused: confirmed.wrongInARow >= SECOND_STEP_APP_PAUSE_AFTER,
          },
          passkeys: keys.map((k) => ({
            id: k.id,
            addedAt: k.createdAt.toISOString(),
            lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
          })),
          recoveryCodesLeft: await repo.countRecoveryCodesLeft(actor.userId),
          rememberedDevices: await repo.countDevices(actor.userId, now()),
          required:
            !!deps.platformAdmins?.is(actor) || (await repo.managesSharedDeck(actor.userId)),
        };
      });
    },

    /** A new key each time, until one is confirmed. */
    async startApp(actor: SecondStepActor): Promise<{ key: string; uri: string }> {
      const key = randomBytes(20);
      await locked(actor, async ({ repo }) => {
        requireFresh(actor, (await methodsOf(repo, actor.userId)).any);
        const sealed = seal(key, actor.userId, env.SECOND_STEP_KEY);
        const started = await repo.startApp(actor.userId, sealed, now());
        return started ? {} : { refused: 'already_set_up' as const };
      });
      const secret = base32(key);
      const label = `Gobbit:${encodeURIComponent(actor.email)}`;
      return {
        key: secret,
        uri: `otpauth://totp/${label}?secret=${secret}&issuer=Gobbit&algorithm=SHA1&digits=6&period=30`,
      };
    },

    async confirmApp(actor: SecondStepActor, code: string) {
      // Counted on its own connection before the code is looked at (D726).
      const limit = await rateLimits.check(
        rateKeys.secondStepApp(actor.userId),
        SECOND_STEP_TRIES_PER_HOUR,
      );
      const { recoveryCodes } = await locked(actor, async (tx) => {
        const { app, confirmed, any } = await methodsOf(tx.repo, actor.userId);
        requireFresh(actor, any);
        if (!limit.allowed) {
          return { refused: 'per_person' as const, retryAfter: limit.retryAfterSeconds };
        }
        if (confirmed) return { refused: 'already_set_up' as const };
        // A key the server key no longer opens means starting again.
        const key = app && openSealed(app.keySealed, actor.userId, env.SECOND_STEP_KEY);
        if (!key) return { refused: 'no_setup' as const };
        const result = checkTotp(key, code, null, now().getTime());
        if (!result.ok) return { refused: 'wrong_code' as const };
        await tx.repo.confirmApp(actor.userId, result.step, now());
        return { recoveryCodes: any ? null : await saveFirst(tx, actor) };
      });
      return added(actor, 'app_added', recoveryCodes);
    },

    removeApp: (actor: SecondStepActor) =>
      remove(
        actor,
        'app_removed',
        async (repo, { confirmed }) => confirmed && (await repo.deleteApp(actor.userId)),
      ),

    async passkeyOptions(actor: SecondStepActor) {
      const label = (await deps.usernameOf?.(actor.userId)) ?? actor.email;
      const { options } = await locked(actor, async ({ repo }) => {
        const { keys, any } = await methodsOf(repo, actor.userId);
        requireFresh(actor, any);
        if (keys.length >= PASSKEYS_PER_PERSON_MAX) return { refused: 'too_many' as const };
        const options = await passkeys.registrationOptions({
          userId: actor.userId,
          label,
          exclude: keys,
        });
        await repo.putChallenge({
          sessionId: actor.sessionId,
          purpose: 'setup',
          challenge: options.challenge,
          expiresAt: new Date(now().getTime() + PASSKEY_PROMPT_MINUTES * MINUTE_MS),
        });
        return { options };
      });
      return options;
    },

    async addPasskey(actor: SecondStepActor, credential: unknown) {
      const { recoveryCodes } = await locked(actor, async (tx) => {
        const { keys, any } = await methodsOf(tx.repo, actor.userId);
        requireFresh(actor, any);
        const challenge = await tx.repo.takeChallenge(actor.sessionId, 'setup', now());
        if (!challenge) return { refused: 'no_prompt' as const };
        if (keys.length >= PASSKEYS_PER_PERSON_MAX) return { refused: 'too_many' as const };
        const passkey = await passkeys.verifyRegistration({ credential, challenge });
        // null from the repo: the credential is already registered
        if (!passkey || !(await tx.repo.addPasskey({ userId: actor.userId, ...passkey }))) {
          return { refused: 'bad_passkey' as const };
        }
        return { recoveryCodes: any ? null : await saveFirst(tx, actor) };
      });
      return added(actor, 'passkey_added', recoveryCodes);
    },

    removePasskey: (actor: SecondStepActor, id: string) =>
      remove(actor, 'passkey_removed', (repo) => repo.deletePasskey(actor.userId, id)),

    async replaceRecoveryCodes(actor: SecondStepActor): Promise<{ recoveryCodes: string[] }> {
      const { recoveryCodes } = await locked(actor, async ({ repo }) => {
        const { any } = await methodsOf(repo, actor.userId);
        requireFresh(actor, any);
        if (!any) return { refused: 'no_setup' as const };
        const recoveryCodes = newRecoveryCodes();
        await repo.replaceRecoveryCodes(actor.userId, recoveryCodes.map(hashRecoveryCode));
        return { recoveryCodes };
      });
      record(actor, 'codes_replaced');
      await mail(actor, 'codes_replaced');
      return { recoveryCodes };
    },

    /**
     * D730: an administrator removes another person's second step. The caller has already
     * passed the `/admin/*` guard; this asks for a pass from the last ten minutes on top.
     */
    async reset(
      admin: Pick<SecondStepActor, 'userId' | 'secondStepAt' | 'requestId'>,
      address: string,
    ): Promise<void> {
      requireFresh(admin, true);
      const { userId: actorId, requestId } = admin;
      const email = normalizeEmail(address);
      const result = await transaction(email, async (tx) => {
        const userId = await tx.findUserId();
        if (!userId) return { refused: 'no_account' as const };
        await tx.repo.lockUser(userId);
        const { keys, any } = await methodsOf(tx.repo, userId);
        if (!any) return { refused: 'no_method' as const, userId };
        const at = now();
        // Sessions first: a pass under way then writes no device (D733).
        const ended = await tx.endSessions(userId, at);
        await tx.repo.deleteApp(userId);
        for (const key of keys) await tx.repo.deletePasskey(userId, key.id);
        await tx.repo.deleteRecoveryCodes(userId);
        await tx.endConfirmations(userId, at);
        await tx.deletePushSubscriptions(userId);
        return { userId, ended };
      });
      if ('refused' in result) {
        decisions.record('auth.second_step_reset', {
          outcome: 'refused',
          reason: result.refused,
          requestId,
          actorId,
          userId: result.userId,
        });
        throw new HttpError(404, NOTHING_TO_RESET_PROBLEM, 'Nothing to reset');
      }
      decisions.record('auth.second_step_reset', {
        outcome: 'reset',
        requestId,
        actorId,
        userId: result.userId,
        sessionsRevoked: result.ended.sessions,
        devicesForgotten: result.ended.devices,
      });
      await mail({ email, requestId }, 'reset');
    },

    /** No fresh step: forgetting only makes the account ask more (D733). */
    async forgetDevices(actor: SecondStepActor): Promise<void> {
      const { devicesForgotten } = await locked(actor, async ({ repo }) => ({
        devicesForgotten: await repo.deleteDevicesForUser(actor.userId),
      }));
      if (devicesForgotten > 0) {
        record(actor, 'devices_forgotten', { reason: 'asked', devicesForgotten });
      }
    },
  };
}

export type SecondStepService = ReturnType<typeof createSecondStepService>;
