import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type ReactElement } from 'react';
import type { DeletionConfirm, DeletionPreview } from '@gobbit/shared';
import { ACCOUNT_UNDO_DAYS } from '@gobbit/shared/limits';
import { isApiError } from '../api/api-error';
import { api, unwrap } from '../api/client';
import { useOnline } from '../api/offline';
import { isNetworkError } from '../api/network-state';
import { queryKeys } from '../api/query-keys';
import { useSignOut } from '../app/use-sign-out';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { Sheet } from '../ui/sheet/Sheet';
import { ErrorState, LoadingState } from '../ui/StatusViews';
import { downloadExport, EXPORT_LABEL, exportErrorMessage } from './export';
import { SettingsSection } from './SettingsSection';

type DeckPlan = DeletionPreview['decks'][number];
type Outcome = DeckPlan['outcome'];

const deletionKey = [...queryKeys.me, 'deletion'] as const;
const MAIL_FAILED = "We couldn't send the closing email, so nothing changed. Try again.";
const CHANGED = 'Your decks changed while you were here. Check what happens to them now.';

/** Handing a deck to its heir is the only outcome that keeps it live; otherwise members wait, or it goes. */
const outcomeFor = (deck: DeckPlan, heirUserId: string | null): Outcome =>
  heirUserId ? 'handover' : deck.members.length ? 'waiting' : 'removed';

function deckText(deck: DeckPlan, heirUserId: string | null): string {
  const heir = deck.members.find((m) => m.userId === heirUserId);
  switch (outcomeFor(deck, heirUserId)) {
    case 'handover':
      return `Goes to ${heir?.name ?? 'its new owner'}, who becomes its owner.`;
    case 'waiting':
      return 'Waits for the Gobbit admins to choose an owner among its members.';
    default:
      return `Goes offline now and is deleted after ${ACCOUNT_UNDO_DAYS} days, unless you undo.`;
  }
}

/**
 * 060 (Story 2): what deleting the account removes and keeps, what happens to each owned deck,
 * then a confirm sheet. `heirs` holds the person's choices over the server's defaults; a refetch after a 409 drops them.
 */
export function DeleteAccountPage(): ReactElement {
  const online = useOnline();
  const { signOut } = useSignOut();
  const plan = useQuery({
    queryKey: deletionKey,
    queryFn: () => unwrap(api.GET('/me/deletion')),
    staleTime: 0,
  });
  const [heirs, setHeirs] = useState<Record<string, string | null>>({});
  const [understood, setUnderstood] = useState(false);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const download = useMutation({ mutationFn: () => downloadExport() });
  const safeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  const close = useMutation({
    mutationFn: (body: DeletionConfirm) =>
      unwrap(api.POST('/me/deletion', { body: body as never })),
    onSuccess: signOut,
    onError: (err) => {
      setAsking(false);
      if (isApiError(err) && err.status === 409) {
        setHeirs({});
        setUnderstood(false);
        setNotice(CHANGED);
        void plan.refetch();
      } else
        setNotice(
          isApiError(err) && err.status === 503
            ? MAIL_FAILED
            : "Couldn't delete your account. Try again.",
        );
    },
  });

  if (plan.isPending) return <LoadingState label="Loading what happens to your decks…" />;
  if (!plan.data) {
    return (
      <ErrorState
        message={
          isNetworkError(plan.error)
            ? "You're offline. Deleting your account needs a connection."
            : "Couldn't load what deleting your account does."
        }
        onRetry={() => void plan.refetch()}
      />
    );
  }

  const { blocked, decks } = plan.data;
  const heirOf = (d: DeckPlan) => (d.deckId in heirs ? heirs[d.deckId] : d.heirUserId);
  const needsAck = decks.some((d) => outcomeFor(d, heirOf(d)) !== 'handover');
  const ready = online && !close.isPending && (!needsAck || understood);
  const confirm = () => {
    setNotice(null);
    close.mutate({
      confirm: true,
      ...(needsAck ? { acknowledged: true as const } : {}),
      decks: decks.map((d) => ({
        deckId: d.deckId,
        outcome: outcomeFor(d, heirOf(d)),
        heirUserId: heirOf(d),
      })),
    });
  };

  return (
    <>
      <SettingsSection title="Delete my account">
        {blocked ? (
          <p className="muted" role="alert">
            You are a Gobbit platform admin, so your account can't be deleted here. The admin list
            is set in the deployment config.
          </p>
        ) : (
          <>
            <p className="muted">
              Goes: your profile, your personal deck and its cards, your sign-in, your send-in
              tokens and your place in every deck.
            </p>
            <p className="muted">
              Stays: the cards you made in shared decks, shown with a placeholder name instead of
              yours. You have {ACCOUNT_UNDO_DAYS} days to undo from the link in the email we send.
            </p>
            <ButtonRow>
              <Button
                icon="file"
                label={EXPORT_LABEL}
                variant="ghost"
                disabled={download.isPending || !online}
                onClick={() => download.mutate()}
              />
            </ButtonRow>
            {download.isError && (
              <p className="form-error" role="alert">
                {exportErrorMessage(download.error)}
              </p>
            )}
          </>
        )}
      </SettingsSection>
      {!blocked && decks.length > 0 && (
        <SettingsSection title="Your decks">
          <ul className="admin-list" aria-label="Decks you own">
            {decks.map((d) => (
              <li key={d.deckId} className="admin-list__item admin-member">
                <div className="admin-member__who">
                  <strong dir="auto">
                    <bdi>{d.name}</bdi>
                  </strong>
                  <span className="muted">{deckText(d, heirOf(d))}</span>
                </div>
                {d.members.length > 0 && (
                  <select
                    aria-label={`New owner of ${d.name}`}
                    value={heirOf(d) ?? ''}
                    onChange={(event) => {
                      setHeirs({ ...heirs, [d.deckId]: event.currentTarget.value || null });
                      setUnderstood(false);
                    }}
                  >
                    {!d.members.some((m) => m.role === 'owner') && (
                      <option value="">No one — wait for an admin</option>
                    )}
                    {d.members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name} — {m.role}
                      </option>
                    ))}
                  </select>
                )}
              </li>
            ))}
          </ul>
        </SettingsSection>
      )}
      {!blocked && (
        <SettingsSection title="Confirm">
          {needsAck && (
            <label className="admin-public__switch">
              <input
                type="checkbox"
                role="switch"
                checked={understood}
                onChange={(event) => setUnderstood(event.currentTarget.checked)}
              />
              I understand what happens to these decks
            </label>
          )}
          {notice && (
            <p className="form-error" role="alert">
              {notice}
            </p>
          )}
          <ButtonRow>
            <Button
              icon="trash"
              label="Delete my account"
              variant="danger"
              disabled={!ready}
              disabledReason={online ? null : 'You’re offline'}
              onClick={() => setAsking(true)}
            />
          </ButtonRow>
        </SettingsSection>
      )}
      {asking && (
        <Sheet
          labelledBy={titleId}
          describedBy={descriptionId}
          onClose={() => setAsking(false)}
          initialFocus={safeRef}
        >
          <h2 id={titleId} className="sheet__title">
            Delete your account?
          </h2>
          <p id={descriptionId} className="sheet__text">
            You will be signed out everywhere now. You have {ACCOUNT_UNDO_DAYS} days to undo it.
          </p>
          <ButtonRow className="sheet__actions">
            <Button
              ref={safeRef}
              icon="close"
              label="Keep my account"
              onClick={() => setAsking(false)}
            />
            <Button
              icon="trash"
              label="Delete"
              variant="danger"
              disabled={close.isPending}
              onClick={confirm}
            />
          </ButtonRow>
        </Sheet>
      )}
    </>
  );
}
