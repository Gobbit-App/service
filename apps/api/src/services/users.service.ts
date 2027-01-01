import { PERSONAL_DECK_NAME, type OwnDeckNoteAction } from '@gobbit/shared';
import type { RegistrationMode, RegistrationReason } from '@gobbit/shared/auth';
import type { Language } from '@gobbit/shared/i18n';
import type { DeckRow } from '@gobbit/db';
import type { UsersRepo } from '../repositories/users.repo';
import type { DecksRepo } from '../repositories/decks.repo';
import type { WaitlistRepo } from '../repositories/waitlist.repo';
import type { DeckInvitesRepo } from '../repositories/deck-invites.repo';
import type { Actor, UserIdentity } from '../types';
import type { LogHash } from '../lib/log-hash';
import { decisionLogger, type DecisionLogger } from '../lib/decision-event';
import { AUTH_DECISION_LEVELS, type AuthDecisions } from './auth.events';
import { DECK_INVITE_DECISION_LEVELS, type DeckInviteDecisions } from './deck-invites.events';
import { OWN_DECK_NOTE_DECISION_LEVELS, type OwnDeckNoteDecisions } from './own-deck-note.events';
import type { ReaderLanguageDecisions, ReaderLanguageDoor } from './reader-language.events';

const UNIQUE_VIOLATION = '23505';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** `display_name` for a user created from an email alone: its local part (D25). */
export function displayNameFromEmail(email: string): string {
  const local = email.split('@')[0];
  return local.length > 0 ? local : email;
}

function isUniqueViolation(err: unknown): boolean {
  const code = (e: unknown) => (e as { code?: unknown } | null)?.code;
  return (
    code(err) === UNIQUE_VIOLATION || code((err as { cause?: unknown })?.cause) === UNIQUE_VIOLATION
  );
}

/** D572: thrown by `register` for an address whose account is closed and not yet erased. */
export class AccountClosed extends Error {
  constructor() {
    super('Account is closed');
    this.name = 'AccountClosed';
  }
}

/** D222: thrown by `register` for `open_sign_in` while the mode is `waitlist`. */
export class RegistrationClosed extends Error {
  constructor() {
    super('Registration is closed');
    this.name = 'RegistrationClosed';
  }
}

export function createUsersService({
  users,
  decks,
  deckInvites,
  waitlist,
  mode,
  logHash,
  decisions = decisionLogger<
    AuthDecisions & DeckInviteDecisions & OwnDeckNoteDecisions & ReaderLanguageDecisions
  >('users', {
    levels: {
      ...AUTH_DECISION_LEVELS,
      ...DECK_INVITE_DECISION_LEVELS,
      ...OWN_DECK_NOTE_DECISION_LEVELS,
    },
  }),
}: {
  users: Pick<
    UsersRepo,
    | 'findByEmail'
    | 'findClosedByEmail'
    | 'createWithAccount'
    | 'transaction'
    | 'lockAddress'
    | 'markOwnDeckNoteDone'
    | 'findReaderLanguage'
    | 'setReaderLanguage'
  >;
  decks: Pick<DecksRepo, 'ensureDefault'>;
  deckInvites: Pick<DeckInvitesRepo, 'convertForAddress'>;
  waitlist: Pick<WaitlistRepo, 'markRegistered'>;
  mode: RegistrationMode;
  logHash: LogHash;
  decisions?: DecisionLogger<
    AuthDecisions & DeckInviteDecisions & OwnDeckNoteDecisions & ReaderLanguageDecisions
  >;
}) {
  const findByEmail = (email: string) => users.findByEmail(normalizeEmail(email));

  return {
    findByEmail,

    /** D222: lookup only, never creates (sign-in request and callback). */
    findExisting: findByEmail,

    async isClosed(email: string): Promise<boolean> {
      return !!(await users.findClosedByEmail(normalizeEmail(email)));
    },

    /** 057 (D541): the first action wins; later ones record `already_done`. */
    async closeOwnDeckNote(actor: Actor, action: OwnDeckNoteAction['action']): Promise<void> {
      const changed = await users.markOwnDeckNoteDone(actor.user.id);
      decisions.record('me.own_deck_note', {
        outcome: changed ? action : 'already_done',
        userId: actor.user.id,
        requestId: actor.requestId ?? 'internal',
      });
    },

    /** 061 (D586): null when never set. */
    findReaderLanguage: (userId: string) => users.findReaderLanguage(userId),

    async setReaderLanguage(actor: Actor, language: Language): Promise<void> {
      const changed = await users.setReaderLanguage(actor.user.id, language);
      decisions.record('me.reader_language', {
        outcome: changed ? 'changed' : 'unchanged',
        reason: changed ? 'own_choice' : undefined,
        language,
        userId: actor.user.id,
        requestId: actor.requestId ?? 'internal',
      });
    },

    /** D587: runs on the door's transaction; record only after it commits. */
    async adoptInviteLanguage(
      r: { users: Pick<UsersRepo, 'adoptIfUnset'> },
      userId: string,
    ): Promise<'set' | 'kept'> {
      return (await r.users.adoptIfUnset(userId)) ? 'set' : 'kept';
    },

    recordLanguageAdopted(
      outcome: 'set' | 'kept',
      {
        door,
        ...fields
      }: { userId: string; deckId: string; door: ReaderLanguageDoor; requestId: string },
    ): void {
      decisions.record('users.reader_language_adopted', {
        outcome,
        reason: outcome === 'set' ? door : 'already_set',
        ...fields,
      });
    },

    /**
     * Phase 3B: every user has exactly one personal deck. Runs on every sign-in and invite
     * callback (inside the callback transaction, before the session opens), so it also covers
     * users created before this phase. Idempotent ("ensure", not "create"). It supersedes
     * D25's "no deck is auto-created".
     */
    async ensurePersonalDeck(user: UserIdentity): Promise<DeckRow> {
      return decks.ensureDefault({ accountId: user.accountId, name: PERSONAL_DECK_NAME });
    },

    /**
     * D25/D241: the single place where users come into existence. `open_sign_in` is refused
     * while the mode is `waitlist` (D222); invites always register. Stores why and by whom.
     * A concurrent insert of the same email loses the unique index race and falls back to
     * reading the winner. Records `users.register`.
     */
    async register(
      rawEmail: string,
      reason: RegistrationReason,
      ctx: { requestId: string; actorId?: string; method?: 'mail' | 'google' },
    ): Promise<{ user: UserIdentity; created: boolean }> {
      const method = ctx.method ?? 'mail';
      const email = normalizeEmail(rawEmail);
      const fields = {
        via: reason,
        actorId: ctx.actorId,
        emailHash: logHash('email', email),
        requestId: ctx.requestId,
        method,
      };
      const existing = await users.findByEmail(email);
      if (existing) {
        decisions.record('users.register', { outcome: 'existing', userId: existing.id, ...fields });
        return { user: existing, created: false };
      }
      if (await users.findClosedByEmail(email)) {
        decisions.record('users.register', {
          outcome: 'refused',
          reason: 'account_closed',
          ...fields,
        });
        throw new AccountClosed();
      }
      if (reason === 'open_sign_in' && mode === 'waitlist') {
        decisions.record('users.register', {
          outcome: 'refused',
          reason: 'registration_closed',
          ...fields,
        });
        throw new RegistrationClosed();
      }
      try {
        const { user, waitlistEntryId, registeredEntryId, converted } = await users.transaction(
          async (tx) => {
            await users.lockAddress(tx, email);
            const created = await users.createWithAccount(
              {
                email,
                displayName: displayNameFromEmail(email),
                via: reason,
                by: ctx.actorId ?? null,
                // D477: someone who got an account outside the waitlist flow is no longer waiting.
                releaseWaitlist: reason !== 'waitlist_invite',
              },
              tx,
            );
            const converted = await deckInvites.convertForAddress(tx, {
              email,
              userId: created.user.id,
              now: new Date(),
            });
            const registeredEntryId = await waitlist.markRegistered(tx, { email, now: new Date() });
            return { ...created, converted, registeredEntryId };
          },
        );
        for (const c of converted) {
          decisions.record('deck_invite.convert', {
            outcome: c.outcome,
            reason: c.reason,
            inviteId: c.inviteId,
            membershipId: c.membershipId ?? undefined,
            userId: user.id,
            requestId: ctx.requestId,
          });
        }
        decisions.record('users.register', { outcome: 'created', userId: user.id, ...fields });
        if (waitlistEntryId) {
          decisions.record('waitlist.registered', {
            outcome: 'removed',
            entryId: waitlistEntryId,
            userId: user.id,
            via: reason,
            method,
            requestId: ctx.requestId,
          });
        }
        if (registeredEntryId) {
          decisions.record('waitlist.registered', {
            outcome: 'registered',
            entryId: registeredEntryId,
            userId: user.id,
            via: reason,
            method,
            requestId: ctx.requestId,
          });
        }
        return { user, created: true };
      } catch (err) {
        if (!isUniqueViolation(err)) {
          throw err;
        }
        const winner = await users.findByEmail(email);
        if (!winner) {
          throw err;
        }
        decisions.record('users.register', { outcome: 'existing', userId: winner.id, ...fields });
        return { user: winner, created: false };
      }
    },
  };
}

export type UsersService = ReturnType<typeof createUsersService>;
