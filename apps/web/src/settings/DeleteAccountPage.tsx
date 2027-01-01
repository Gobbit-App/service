import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type ReactElement } from 'react';
import type { DeletionConfirm, DeletionPreview } from '@gobbit/shared';
import { ACCOUNT_UNDO_DAYS } from '@gobbit/shared/limits';
import { isApiError, isNotSetUp } from '../api/api-error';
import { api, unwrap } from '../api/client';
import { useOnline } from '../api/offline';
import { PROBLEM_COPY } from '../api/problem-messages';
import { SECOND_STEP_NOTE_COPY } from '../deck-header/second-step-note-copy';
import { isNetworkError } from '../api/network-state';
import { useFrameLanguage } from '../i18n/reader-frame';
import { queryKeys } from '../api/query-keys';
import { useSignOut } from '../app/use-sign-out';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { Sheet } from '../ui/sheet/Sheet';
import { ErrorState, LoadingState } from '../ui/StatusViews';
import { downloadExport, exportErrorMessage } from './export';
import { SettingsSection } from './SettingsSection';
import { SETTINGS_COPY } from './settings-copy';

type DeckPlan = DeletionPreview['decks'][number];
type Outcome = DeckPlan['outcome'];

const deletionKey = [...queryKeys.me, 'deletion'] as const;
/** Handing a deck to its heir is the only outcome that keeps it live; otherwise members wait, or it goes. */
const outcomeFor = (deck: DeckPlan, heirUserId: string | null): Outcome =>
  heirUserId ? 'handover' : deck.members.length ? 'waiting' : 'removed';

function deckText(
  deck: DeckPlan,
  heirUserId: string | null,
  copy: (typeof SETTINGS_COPY)['en']['deletion'],
): string {
  const heir = deck.members.find((m) => m.userId === heirUserId);
  switch (outcomeFor(deck, heirUserId)) {
    case 'handover':
      return heir?.name ? copy.handover(heir.name) : copy.handoverUnknown;
    case 'waiting':
      return copy.waiting;
    default:
      return copy.removed(ACCOUNT_UNDO_DAYS);
  }
}

/**
 * 060 (Story 2): what deleting the account removes and keeps, what happens to each owned deck,
 * then a confirm sheet. `heirs` holds the person's choices over the server's defaults; a refetch after a 409 drops them.
 */
export function DeleteAccountPage(): ReactElement {
  const language = useFrameLanguage();
  const copy = SETTINGS_COPY[language].deletion;
  const data = SETTINGS_COPY[language].data;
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
  const [notice, setNotice] = useState<'changed' | 'mailFailed' | 'failed' | 'notSetUp' | null>(
    null,
  );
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
        setNotice('changed');
        void plan.refetch();
      } else if (isNotSetUp(err)) setNotice('notSetUp');
      else setNotice(isApiError(err) && err.status === 503 ? 'mailFailed' : 'failed');
    },
  });

  if (plan.isPending) return <LoadingState label={copy.loading} />;
  if (!plan.data) {
    return (
      <ErrorState
        message={isNetworkError(plan.error) ? copy.offline : copy.loadFailed}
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
      <SettingsSection title={data.deleteAccount}>
        {blocked ? (
          <p className="muted" role="alert">
            {copy.blocked}
          </p>
        ) : (
          <>
            <p className="muted">{copy.goes}</p>
            <p className="muted">{copy.stays(ACCOUNT_UNDO_DAYS)}</p>
            <ButtonRow>
              <Button
                icon="file"
                label={data.download}
                variant="ghost"
                disabled={download.isPending || !online}
                onClick={() => download.mutate()}
              />
            </ButtonRow>
            {download.isError && (
              <p className="form-error" role="alert">
                {exportErrorMessage(download.error, language)}
              </p>
            )}
          </>
        )}
      </SettingsSection>
      {!blocked && decks.length > 0 && (
        <SettingsSection title={copy.decksTitle}>
          <ul className="admin-list" aria-label={copy.decksList}>
            {decks.map((d) => (
              <li key={d.deckId} className="admin-list__item admin-member">
                <div className="admin-member__who">
                  <strong>
                    <bdi>{d.name}</bdi>
                  </strong>
                  <span className="muted">{deckText(d, heirOf(d), copy)}</span>
                </div>
                {d.members.length > 0 && (
                  <select
                    aria-label={copy.newOwner(d.name)}
                    value={heirOf(d) ?? ''}
                    onChange={(event) => {
                      setHeirs({ ...heirs, [d.deckId]: event.currentTarget.value || null });
                      setUnderstood(false);
                    }}
                  >
                    {!d.members.some((m) => m.role === 'owner') && (
                      <option value="">{copy.noOne}</option>
                    )}
                    {d.members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {copy.member(m.name, m.role)}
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
        <SettingsSection title={copy.confirmTitle}>
          {needsAck && (
            <label className="admin-public__switch">
              <input
                type="checkbox"
                role="switch"
                checked={understood}
                onChange={(event) => setUnderstood(event.currentTarget.checked)}
              />
              {copy.understood}
            </label>
          )}
          {notice && (
            <p className="form-error" role="alert">
              {notice === 'notSetUp' ? PROBLEM_COPY[language].notSetUp : copy[notice]}
            </p>
          )}
          {notice === 'notSetUp' && (
            <ButtonRow>
              <ButtonLink
                href="/settings/second-step"
                icon="forward"
                label={SECOND_STEP_NOTE_COPY[language].setUp}
              />
            </ButtonRow>
          )}
          <ButtonRow>
            <Button
              icon="trash"
              label={data.deleteAccount}
              variant="danger"
              disabled={!ready}
              disabledReason={online ? null : data.offline}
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
            {copy.sheetTitle}
          </h2>
          <p id={descriptionId} className="sheet__text">
            {copy.sheetText(ACCOUNT_UNDO_DAYS)}
          </p>
          <ButtonRow className="sheet__actions">
            <Button
              ref={safeRef}
              icon="close"
              label={copy.keepAccount}
              onClick={() => setAsking(false)}
            />
            <Button
              icon="trash"
              label={copy.delete}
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
