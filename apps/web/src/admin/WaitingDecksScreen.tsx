import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type ReactElement } from 'react';
import type { WaitingDeckList } from '@gobbit/shared';
import { ROLE_LABELS } from '@gobbit/shared/authz';
import { isNotSetUp } from '../api/api-error';
import { isNetworkError } from '../api/network-state';
import { useOnline } from '../api/offline';
import { relativeTime } from '../lib/relative-time';
import { SecondStepNeeded } from '../settings/SecondStepNeeded';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { Sheet } from '../ui/sheet/Sheet';
import { EmptyState, ErrorState, LoadingState } from '../ui/StatusViews';
import { waitlistErrorMessages } from './waitlist-copy';
import { useWaitingDeckActions, waitingDecksQuery } from './waiting-decks-queries';

type WaitingDeck = WaitingDeckList['decks'][number];

/** 060: one deck waiting for an owner — pick a member to make owner, or delete the deck; each confirms in a sheet. */
function WaitingDeckRow({
  deck,
  now,
  online,
}: {
  deck: WaitingDeck;
  now: Date;
  online: boolean;
}): ReactElement {
  const baseId = useId();
  const titleId = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  const { makeOwner, remove } = useWaitingDeckActions();
  const [userId, setUserId] = useState(deck.members[0]?.userId ?? '');
  const [confirm, setConfirm] = useState<'owner' | 'delete' | null>(null);
  const member = deck.members.find((m) => m.userId === userId);
  const busy = makeOwner.isPending || remove.isPending;
  const offline = online ? null : 'Needs a connection';
  const error = makeOwner.error ?? remove.error;
  const close = () => setConfirm(null);

  return (
    <li className="admin-list__item waitlist-row">
      <div className="waitlist-row__who">
        <strong className="waitlist-row__email">
          <bdi>{deck.name}</bdi>
        </strong>
        <span className="muted">
          Waiting for an owner since {relativeTime(new Date(deck.waitingSince), now)}
        </span>
      </div>
      <ButtonRow>
        <Button
          icon="trash"
          label="Delete deck"
          aria-label={`Delete ${deck.name}`}
          variant="danger"
          disabled={busy}
          disabledReason={offline}
          onClick={() => setConfirm('delete')}
        />
      </ButtonRow>
      <div className="waitlist-row__invite field-group">
        <label className="field" htmlFor={`${baseId}-member`}>
          Member
        </label>
        <select
          id={`${baseId}-member`}
          value={userId}
          disabled={deck.members.length === 0}
          onChange={(e) => setUserId(e.currentTarget.value)}
        >
          {deck.members.length === 0 && <option value="">No members</option>}
          {deck.members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name} ({ROLE_LABELS[m.role].label})
            </option>
          ))}
        </select>
        <Button
          icon="key"
          label="Make owner"
          aria-label={`Make owner of ${deck.name}`}
          disabled={busy || !member}
          disabledReason={offline}
          onClick={() => setConfirm('owner')}
        />
      </div>
      {confirm && (
        <Sheet labelledBy={titleId} onClose={close} initialFocus={keepRef}>
          <h2 id={titleId} className="sheet__title">
            {confirm === 'owner' ? `Make ${member?.name} the owner?` : `Delete ${deck.name}?`}
          </h2>
          <p className="sheet__text">
            {confirm === 'owner'
              ? `${member?.name} becomes the owner of ${deck.name}.`
              : 'The deck and its images are deleted.'}
          </p>
          <ButtonRow className="sheet__actions">
            <Button ref={keepRef} icon="close" label="Keep" variant="ghost" onClick={close} />
            <Button
              icon={confirm === 'owner' ? 'key' : 'trash'}
              label={confirm === 'owner' ? 'Make owner' : 'Delete deck'}
              variant={confirm === 'owner' ? 'primary' : 'danger'}
              disabled={busy}
              onClick={() =>
                confirm === 'owner'
                  ? makeOwner.mutate({ id: deck.deckId, userId }, { onSettled: close })
                  : remove.mutate(deck.deckId, { onSettled: close })
              }
            />
          </ButtonRow>
        </Sheet>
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

/** 060: the platform admin's decks whose owners left, longest waiting first. */
export function WaitingDecksScreen(): ReactElement {
  const online = useOnline();
  const query = useQuery(waitingDecksQuery());
  const decks = query.data?.decks ?? [];
  const now = new Date();

  return (
    <section className="waitlist-admin" aria-labelledby="waiting-decks-title">
      <h2 id="waiting-decks-title">Decks waiting for an owner</h2>
      {query.isPending ? (
        <LoadingState label="Loading the decks…" />
      ) : isNotSetUp(query.error) ? (
        <SecondStepNeeded />
      ) : query.isError && decks.length === 0 ? (
        <ErrorState
          message={
            isNetworkError(query.error)
              ? "You're offline. This list needs a connection."
              : "Couldn't load the decks."
          }
          onRetry={() => void query.refetch()}
        />
      ) : decks.length === 0 ? (
        <EmptyState title="No one here">No deck is waiting for an owner.</EmptyState>
      ) : (
        <ul className="admin-list" aria-label="Waiting decks">
          {decks.map((deck) => (
            <WaitingDeckRow key={deck.deckId} deck={deck} now={now} online={online} />
          ))}
        </ul>
      )}
    </section>
  );
}
