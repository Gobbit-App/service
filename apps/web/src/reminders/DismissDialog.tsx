import { useEffect, useId, useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import type { Item } from '@gobbit/shared';
import { codePointLength } from '@gobbit/shared/card-limits';
import { REMINDER_RESOLUTION_MAX } from '@gobbit/shared/reminder-constants';
import { useOnline } from '../api/offline';
import { REPORT_COPY } from '../cards/report-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { UI_COPY } from '../ui/ui-copy';
import { REMINDER_COPY } from './reminder-copy';
import { dismissErrorMessage, useDismiss } from './use-dismiss';
import './reminders.css';

export const DISMISS_OFFLINE = REMINDER_COPY.en.offline;

/**
 * contracts/web-ui.md: dismiss a reminder. "Done" starts off, so marking it done is a deliberate
 * choice; "Dismiss without marking done" closes it either way. Native modal dialog (focus kept
 * inside, Escape cancels, focus returns). Mount it only while asking.
 */
export function DismissDialog({
  item,
  deckSlug,
  onClose,
}: {
  item: Item;
  deckSlug: string;
  onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  const switchRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const counterId = useId();
  const noteId = useId();
  const online = useOnline();
  const language = useFrameLanguage();
  const copy = REMINDER_COPY[language];
  const [titleBefore, titleAfter] = copy.title.split('{name}');
  const dismiss = useDismiss(item, deckSlug);
  const [done, setDone] = useState(false);
  const [resolution, setResolution] = useState('');

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // jsdom has no showModal; browsers all do (the PWA's targets).
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    switchRef.current?.focus();
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const onCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    onClose();
  };

  const length = codePointLength(resolution.trim());
  const tooLong = length > REMINDER_RESOLUTION_MAX;
  const offline = online ? null : UI_COPY[language].offlineReason;
  const busy = dismiss.isPending;

  const submit = (asDone: boolean) => {
    const text = resolution.trim();
    dismiss.mutate({ done: asDone, ...(text ? { resolution: text } : {}) }, { onSuccess: onClose });
  };

  return (
    <dialog ref={ref} className="dismiss-dialog" aria-labelledby={titleId} onCancel={onCancel}>
      <div className="dismiss-dialog__body">
        <h2 id={titleId} className="dismiss-dialog__title">
          {titleBefore}
          <bdi>{item.title}</bdi>
          {titleAfter}
        </h2>
        <label className="switch dismiss-dialog__done">
          <input
            ref={switchRef}
            type="checkbox"
            role="switch"
            checked={done}
            disabled={busy}
            onChange={(event) => setDone(event.currentTarget.checked)}
          />
          <span>{copy.done}</span>
        </label>
        <div className="field">
          <label htmlFor={`${titleId}-resolution`}>{copy.whatHappened}</label>
          <textarea
            id={`${titleId}-resolution`}
            rows={3}
            value={resolution}
            disabled={busy}
            aria-invalid={tooLong ? true : undefined}
            aria-describedby={counterId}
            onChange={(event) => setResolution(event.currentTarget.value)}
          />
          <p id={counterId} className={tooLong ? 'field__error' : 'field__hint'}>
            {length}/{REMINDER_RESOLUTION_MAX}
          </p>
        </div>
        {!online && (
          <p id={noteId} className="muted">
            {copy.offline}
          </p>
        )}
        {dismiss.isError && (
          <p className="form-error" role="alert">
            {dismissErrorMessage(dismiss.error, language)}
          </p>
        )}
        <ButtonRow>
          <Button
            icon="check"
            label={copy.markDone}
            disabledReason={offline ?? (done ? null : copy.doneOffReason)}
            disabled={busy || tooLong}
            onClick={() => submit(true)}
          />
          <Button
            icon="bell-off"
            label={copy.dismissOnly}
            variant="ghost"
            disabledReason={offline}
            disabled={busy || tooLong}
            onClick={() => submit(false)}
          />
          <Button
            icon="close"
            label={REPORT_COPY[language].cancel}
            variant="link"
            onClick={onClose}
          />
        </ButtonRow>
      </div>
    </dialog>
  );
}
