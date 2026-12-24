import { RATE_PASSWORD_PER_IDENTIFIER } from '@gobbit/shared';
import { verifyDummy, verifyPassword } from '../auth/password-hash';
import type { Env } from '../env';
import { rateLimited, signInRefused } from '../errors/http-errors';
import type { DecisionLogger } from '../lib/decision-event';
import type { LogHash } from '../lib/log-hash';
import { rateKeys } from '../lib/rate-window';
import type { PasswordCredentialsRepo } from '../repositories/password-credentials.repo';
import type { SessionsRepo } from '../repositories/sessions.repo';
import type { UsersRepo } from '../repositories/users.repo';
import type { AuthDecisions } from './auth.events';
import type { RateLimitService } from './rate-limit.service';

/** The repositories that open a session, bound to one transaction. */
export interface PasswordSignInRepos {
  users: Pick<UsersRepo, 'lockLive'>;
  credentials: Pick<PasswordCredentialsRepo, 'findForUpdate'>;
  sessions: SessionsRepo;
}

type Refusal = NonNullable<AuthDecisions['auth.password_sign_in']['reason']>;

export function createPasswordService(deps: {
  env: Pick<Env, 'CALLBACK_PER_IP_PER_HOUR'>;
  users: Pick<UsersRepo, 'findForSignIn'>;
  credentials: Pick<PasswordCredentialsRepo, 'findByUserId'>;
  rateLimits: Pick<RateLimitService, 'check'>;
  transaction: <T>(fn: (repos: PasswordSignInRepos) => Promise<T>) => Promise<T>;
  openSession: (
    userId: string,
    userAgent: string | null,
    sessions: SessionsRepo,
  ) => Promise<{ token: string }>;
  logHash: LogHash;
  decisions: DecisionLogger<AuthDecisions>;
}) {
  return {
    /** D651/D652: limits (IP first), then exactly one verification, then one refusal for all. */
    async signIn(input: {
      identifier: string;
      password: string;
      ip: string;
      userAgent: string | null;
      requestId: string;
    }): Promise<{ token: string }> {
      const identifier = input.identifier.trim().toLowerCase();
      const by = identifier.includes('@') ? 'email' : 'username';
      const identifierHash = deps.logHash(by, identifier);
      const subject = {
        requestId: input.requestId,
        ipHash: deps.logHash('ip', input.ip),
        identifierHash,
        by,
      } as const;
      const record = (reason: Refusal, userId?: string) =>
        deps.decisions.record('auth.password_sign_in', {
          outcome: 'refused',
          reason,
          userId,
          ...subject,
        });

      const limits = [
        ['per_ip', rateKeys.passwordSignInIp(input.ip), deps.env.CALLBACK_PER_IP_PER_HOUR],
        [
          'per_identifier',
          rateKeys.passwordSignInIdentifier(identifierHash),
          RATE_PASSWORD_PER_IDENTIFIER,
        ],
      ] as const;
      for (const [reason, key, limit] of limits) {
        const result = await deps.rateLimits.check(key, limit);
        if (!result.allowed) {
          record(reason);
          throw rateLimited(result.retryAfterSeconds);
        }
      }

      const refuse = (reason: Refusal, userId?: string): never => {
        record(reason, userId);
        throw signInRefused();
      };

      const user = await deps.users.findForSignIn(by, identifier);
      const credential = user && !user.closed ? await deps.credentials.findByUserId(user.id) : null;
      const matches = credential
        ? await verifyPassword(credential.passwordHash, input.password)
        : await verifyDummy(input.password);
      if (!user) return refuse('unknown');
      if (user.closed) return refuse('closed', user.id);
      if (!credential) return refuse('no_password', user.id);
      if (!matches) return refuse('wrong_password', user.id);

      // D653: a reset or a close that lands after the verification must win.
      const session = await deps.transaction(async (r) => {
        const current = await r.credentials.findForUpdate(user.id);
        if (current?.passwordHash !== credential.passwordHash) return null;
        if (!(await r.users.lockLive(user.id))) return null;
        return deps.openSession(user.id, input.userAgent, r.sessions);
      });
      if (!session) return refuse('changed', user.id);

      deps.decisions.record('auth.password_sign_in', {
        outcome: 'signed_in',
        userId: user.id,
        ...subject,
      });
      return { token: session.token };
    },
  };
}

export type PasswordService = ReturnType<typeof createPasswordService>;
