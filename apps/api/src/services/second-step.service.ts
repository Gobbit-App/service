import { randomBytes } from 'node:crypto';
import {
  PASSKEY_PROMPT_MINUTES,
  PASSKEYS_PER_PERSON_MAX,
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
  notFound,
  rateLimited,
  secondStepRequired,
  unprocessable,
} from '../errors/http-errors';
import type { DecisionLogger } from '../lib/decision-event';
import { lineSink } from '../lib/logger';
import { rateKeys } from '../lib/rate-window';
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
  /** Route pattern, for the gate event. */
  route?: string;
}

export interface SecondStepTx {
  repo: SecondStepRepo;
  markSessionPassed(sessionId: string, at: Date): Promise<void>;
  /** The last method is gone: no session, share token or hand-off link stays confirmed. */
  endConfirmations(userId: string, now: Date): Promise<void>;
}

type ChangeReason = NonNullable<SecondStepDecisions['auth.second_step_change']['reason']>;
type Refusal = { refused: ChangeReason; retryAfter?: number };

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

  /** One locked transaction; a refusal is returned so that what it used up stays used. */
  async function locked<R extends object>(
    actor: SecondStepActor,
    fn: (tx: SecondStepTx) => Promise<R>,
  ): Promise<Exclude<R, Refusal>> {
    const result = await transaction(actor.email, async (tx) => {
      await tx.repo.lockUser(actor.userId);
      return fn(tx);
    });
    if ('refused' in result && result.refused) return refuse(actor, result as unknown as Refusal);
    return result as Exclude<R, Refusal>;
  }

  function refuse(actor: SecondStepActor, { refused, retryAfter }: Refusal): never {
    record(actor, 'refused', { reason: refused });
    if (refused === 'per_person') throw rateLimited(retryAfter!);
    throw REFUSALS[refused as keyof typeof REFUSALS]();
  }

  /** D727: with a method in place, a change needs a pass from the last ten minutes. */
  function requireFresh(actor: SecondStepActor, hasMethod: boolean) {
    const at = actor.secondStepAt;
    if (!hasMethod) return;
    if (at && now().getTime() - at.getTime() <= SECOND_STEP_FRESH_MINUTES * MINUTE_MS) return;
    const { requestId, userId, sessionId, route } = actor;
    decisions.record('auth.second_step_gate', {
      outcome: 'required',
      reason: 'not_fresh',
      requestId,
      userId,
      sessionId,
      route,
    });
    throw secondStepRequired('not_fresh');
  }

  /** After commit; a mail that cannot be sent never undoes the change (FR-007). */
  async function mail(
    actor: SecondStepActor,
    change: SecondStepChange,
    extra: { first?: boolean; off?: boolean } = {},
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
