import type { Db, DbTx } from '@gobbit/db';
import type { Env } from '../env';
import type { Mailer } from '../mail/mailer';
import type { Logger } from '../lib/logger';
import { decisionLogger } from '../lib/decision-event';
import { createPlatformAdmins } from '../access/platform-admin';
import { createWaitlistRepo } from '../repositories/waitlist.repo';
import { createMagicLinksRepo } from '../repositories/magic-links.repo';
import { createUsersRepo, lockAddress } from '../repositories/users.repo';
import { createDecksRepo } from '../repositories/decks.repo';
import { createMembershipsRepo } from '../repositories/memberships.repo';
import { createDeckInvitesRepo } from '../repositories/deck-invites.repo';
import { createUsersService } from './users.service';
import { createWaitlistAdminService, type WaitlistAdminTxRepos } from './waitlist-admin.service';
import {
  ADMIN_ACCESS_DECISION_LEVELS,
  WAITLIST_ADMIN_DECISION_LEVELS,
  type AdminAccessDecisions,
  type WaitlistAdminDecisions,
} from './waitlist-admin.events';

/** What the users service needs besides its repos (D222, D241). */
export type RegistrationDeps = Omit<
  Parameters<typeof createUsersService>[0],
  'users' | 'decks' | 'deckInvites' | 'waitlist'
>;

export function adminTxRepos(tx: DbTx): WaitlistAdminTxRepos {
  const users = createUsersRepo(tx);
  const deckInvites = createDeckInvitesRepo(tx);
  return {
    waitlist: createWaitlistRepo(tx),
    magicLinks: createMagicLinksRepo(tx),
    users: {
      // D505: the address lock orders a ride-along against a registration of the same address.
      findByEmail: async (email) => {
        await lockAddress(tx, email);
        return users.findByEmail(email);
      },
    },
    decks: createDecksRepo(tx),
    deckInvites: {
      insertIfAbsent: (v) => deckInvites.insertIfAbsent(tx, v),
      renew: (id, expiresAt) => deckInvites.renew(tx, id, expiresAt),
      findById: (id) => deckInvites.findById(id),
    },
    memberships: createMembershipsRepo(tx),
  };
}

/** 032: the platform-admin guard (D234) and the admin waitlist service. */
export function buildAdminServices(deps: {
  db: Db;
  env: Env;
  mailer: Mailer;
  now: () => Date;
  logger: Logger;
}) {
  const { db, env, mailer, now, logger } = deps;
  const platformAdmins = createPlatformAdmins({
    admins: env.PLATFORM_ADMINS,
    windowHours: env.SENSITIVE_SECOND_CHECK_WINDOW,
    now,
    decisions: decisionLogger<AdminAccessDecisions>('admin', {
      parent: logger,
      levels: ADMIN_ACCESS_DECISION_LEVELS,
    }),
  });
  return {
    platformAdmins,
    adminDecks: createDecksRepo(db),
    waitlistAdmin: createWaitlistAdminService({
      env,
      now,
      mailer,
      waitlist: createWaitlistRepo(db),
      platformAdmins,
      transaction: (fn) => db.transaction((tx) => fn(adminTxRepos(tx))),
      decisions: decisionLogger<WaitlistAdminDecisions>('waitlist-admin', {
        parent: logger,
        levels: WAITLIST_ADMIN_DECISION_LEVELS,
      }),
    }),
  };
}
