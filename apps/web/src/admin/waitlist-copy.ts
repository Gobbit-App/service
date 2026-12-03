import type { AdminWaitlistEntry, AdminWaitlistInviteResult } from '@gobbit/shared';
import { isApiError } from '../api/api-error';
import { GENERIC_SAVE_ERROR, problemMessages } from '../api/problem-messages';
import { relativeTime } from '../lib/relative-time';

/** 032 problem types in the screen's own words (the list refreshes behind them). */
const WAITLIST_PROBLEM_COPY: Readonly<Record<string, string>> = {
  '/problems/waitlist-not-confirmed': "This person hasn't confirmed their email yet.",
  '/problems/waitlist-removed': 'This entry was removed.',
  '/problems/waitlist-invited': 'Invited people keep their place; they can’t be removed.',
};

const FALLBACK = "Couldn't update the waitlist. Check your connection and try again.";

/** Lines to show under a failed invite or removal. */
export function waitlistErrorMessages(err: unknown): string[] {
  const type = isApiError(err) ? err.problem?.type : undefined;
  const copy = type ? WAITLIST_PROBLEM_COPY[type] : undefined;
  if (copy) return [copy];
  return problemMessages(err).map((m) => (m === GENERIC_SAVE_ERROR ? FALLBACK : m));
}

export const DECK_SKIPPED_COPY: Readonly<
  Record<NonNullable<AdminWaitlistInviteResult['deckSkipped']>, string>
> = {
  already_invited: 'The deck was not added: they already have an invite to it.',
  already_member: 'The deck was not added: they are already a member.',
  account_exists: 'The deck was not added: they already have an account.',
  admin_address: 'The deck was not added: this is an admin address.',
};

/** Which actions a row offers: invite (confirmed), resend (invited), remove (not yet invited). */
export function waitlistActions(status: AdminWaitlistEntry['status']): {
  invite: 'invite' | 'resend' | null;
  remove: boolean;
} {
  switch (status) {
    case 'confirmed':
      return { invite: 'invite', remove: true };
    case 'pending':
      return { invite: null, remove: true };
    case 'invited':
      return { invite: 'resend', remove: false };
    case 'removed':
      return { invite: null, remove: false };
  }
}

/** The row's muted meta: kind, when, the deck riding along, and whether they registered or got no mail. */
export function waitlistMeta(entry: AdminWaitlistEntry, kindLabel: string, now: Date): string {
  const parts = [kindLabel, waitlistWhen(entry, now)];
  if (entry.deck) parts.push(`${entry.deck.name} (${entry.role})`);
  if (entry.registeredAt) parts.push('Registered');
  if (entry.status === 'invited' && !entry.inviteMailedAt) parts.push('Not mailed');
  return parts.join(' · ');
}

/** The row's "when" line: the step that put the entry in its current tab. */
export function waitlistWhen(entry: AdminWaitlistEntry, now: Date): string {
  const ago = (iso: string) => relativeTime(new Date(iso), now);
  switch (entry.status) {
    case 'confirmed':
      return `Confirmed ${ago(entry.confirmedAt ?? entry.createdAt)}`;
    case 'invited': {
      const by = entry.invitedBy ? ` by ${entry.invitedBy.displayName}` : '';
      return `Invited ${ago(entry.invitedAt ?? entry.createdAt)}${by}`;
    }
    case 'removed':
      return `Removed ${ago(entry.removedAt ?? entry.createdAt)}`;
    case 'pending':
      return `Joined ${ago(entry.createdAt)}`;
  }
}
