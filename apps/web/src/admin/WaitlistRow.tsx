import { useId, useState, type ReactElement } from 'react';
import type { AdminWaitlistEntry } from '@gobbit/shared';
import { WAITLIST_KIND_LABELS } from '@gobbit/shared/waitlist-constants';
import { ROLE_LABELS } from '@gobbit/shared/authz';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { useAdminDecks, useInviteEntry, useRemoveEntry } from './waitlist-queries';
import {
  DECK_SKIPPED_COPY,
  waitlistActions,
  waitlistErrorMessages,
  waitlistMeta,
} from './waitlist-copy';

const RIDE_ALONG_ROLES = ['reader', 'editor'] as const;

/**
 * 032: one waitlist entry — email, kind, note and when — with Invite / Resend and Remove
 * (after a confirm). A failed email after a successful invite is reported to the screen.
 */
export function WaitlistRow({
  entry,
  now,
  online,
  onMailFailed,
  onDeckSkipped,
}: {
  entry: AdminWaitlistEntry;
  now: Date;
  online: boolean;
  /** The row leaves its tab once invited, so the screen keeps the "resend" notice. */
  onMailFailed: (entry: AdminWaitlistEntry) => void;
  /** Same reason: the row leaves its tab, so the screen keeps the "deck not added" notice. */
  onDeckSkipped?: (entry: AdminWaitlistEntry, notice: string) => void;
}): ReactElement {
  const baseId = useId();
  const invite = useInviteEntry();
  const remove = useRemoveEntry();
  const [confirming, setConfirming] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [deckId, setDeckId] = useState('');
  const [role, setRole] = useState<(typeof RIDE_ALONG_ROLES)[number]>('reader');
  const [skipped, setSkipped] = useState<string | null>(null);
  const decks = useAdminDecks(choosing);
  const actions = waitlistActions(entry.status);
  const canInvite = actions.invite && !entry.registeredAt;
  const busy = invite.isPending || remove.isPending;
  const offline = online ? null : 'Needs a connection';
  const error = invite.error ?? remove.error;
  const send = (body?: { deckId: string; role: 'reader' | 'editor' }) =>
    invite.mutate(
      { id: entry.id, ...(body ? { body } : {}) },
      {
        onSuccess: (result) => {
          setChoosing(false);
          if (!result.mailSent) onMailFailed(result.entry);
          if (result.deckSkipped) {
            setSkipped(DECK_SKIPPED_COPY[result.deckSkipped]);
            onDeckSkipped?.(result.entry, DECK_SKIPPED_COPY[result.deckSkipped]);
          }
        },
      },
    );
  const inviteVerb = actions.invite === 'invite' ? 'Invite' : 'Resend the link to';

  return (
    <li className="admin-list__item waitlist-row">
      <div className="waitlist-row__who">
        <strong className="waitlist-row__email">{entry.email}</strong>
        <span className="muted">{waitlistMeta(entry, WAITLIST_KIND_LABELS[entry.kind], now)}</span>
        {entry.note && (
          <p className="waitlist-row__note" dir="auto">
            {entry.note}
          </p>
        )}
      </div>
      <ButtonRow>
        {canInvite && !choosing && (
          <Button
            icon="send"
            label={actions.invite === 'invite' ? 'Invite' : 'Resend'}
            aria-label={`${inviteVerb} ${entry.email}`}
            variant={actions.invite === 'invite' ? 'primary' : 'ghost'}
            disabled={busy}
            disabledReason={offline}
            onClick={() => (actions.invite === 'invite' ? setChoosing(true) : send())}
          />
        )}
        {canInvite && choosing && (
          <>
            <Button
              icon="send"
              label="Send"
              aria-label={`Send invite to ${entry.email}`}
              disabled={busy}
              disabledReason={offline}
              onClick={() => send(deckId ? { deckId, role } : undefined)}
            />
            <Button
              icon="close"
              label="Cancel"
              aria-label={`Cancel inviting ${entry.email}`}
              variant="ghost"
              onClick={() => setChoosing(false)}
            />
          </>
        )}
        {actions.remove &&
          (confirming ? (
            <>
              <Button
                icon="user-minus"
                label="Remove"
                aria-label={`Remove ${entry.email}`}
                variant="danger"
                disabled={busy}
                disabledReason={offline}
                onClick={() => remove.mutate(entry.id, { onSettled: () => setConfirming(false) })}
              />
              <Button
                icon="close"
                label="Keep"
                variant="ghost"
                onClick={() => setConfirming(false)}
              />
            </>
          ) : (
            <Button
              icon="user-minus"
              label="Remove"
              aria-label={`Remove ${entry.email}`}
              variant="danger"
              disabled={busy}
              disabledReason={offline}
              onClick={() => setConfirming(true)}
            />
          ))}
      </ButtonRow>
      {choosing && decks.isSuccess && (
        <div className="waitlist-row__invite field-group">
          <label className="field" htmlFor={`${baseId}-deck`}>
            Deck
          </label>
          <select
            id={`${baseId}-deck`}
            value={deckId}
            onChange={(e) => setDeckId(e.currentTarget.value)}
          >
            <option value="">No deck</option>
            {decks.data?.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <label className="field" htmlFor={`${baseId}-role`}>
            Role
          </label>
          <select
            id={`${baseId}-role`}
            value={role}
            disabled={!deckId}
            onChange={(e) => setRole(e.currentTarget.value as typeof role)}
          >
            {RIDE_ALONG_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r].label}
              </option>
            ))}
          </select>
        </div>
      )}
      {skipped && (
        <p className="muted waitlist-row__notice" role="status">
          {skipped}
        </p>
      )}
      {error && (
        <div className="form-error" role="alert">
          {waitlistErrorMessages(error).map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      )}
    </li>
  );
}
