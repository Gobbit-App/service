import { useEffect, useId, useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Item } from '@gobbit/shared';
import { codePointLength } from '@gobbit/shared/card-limits';
import { frameOf, type Language } from '@gobbit/shared/i18n';
import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  reportInputSchema,
  type MyReport,
  type ReportReason,
} from '@gobbit/shared/reports';
import { isApiError } from '../api/api-error';
import { useOnline } from '../api/offline';
import { myReportQuery, useSubmitReport, useWithdrawReport } from '../api/reports';
import { Button } from '../ui/buttons/Button';
import { showToast } from '../ui/toast-store';
import { REPORT_COPY, type ReportCopy } from './report-copy';
// The dialog shell (and its phone button labels) is DismissDialog's.
import '../reminders/reminders.css';
import './report.css';

function errorMessage(err: unknown, copy: ReportCopy, fallback = copy.failed): string {
  if (!isApiError(err)) return fallback;
  if (err.status === 429) {
    return copy.limit(Math.ceil(Number(err.problem?.retryAfter || 3600) / 3600));
  }
  return err.status === 404 ? copy.gone : fallback;
}

/**
 * 064 (D643): report a card to the deck's curators, or change or withdraw your open report.
 * Native modal dialog like DismissDialog; mount it only while asking.
 */
export default function ReportSheet({
  item,
  language,
  onClose,
}: {
  item: Item;
  /** The deck's language (D644). */
  language: Language;
  onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const copy = REPORT_COPY[language];
  const { lang, dir } = frameOf(language);
  const online = useOnline();
  const mine = useQuery(myReportQuery(item.id));

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // jsdom has no showModal; browsers all do (the PWA's targets).
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const onCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    onClose();
  };

  return (
    <dialog
      ref={ref}
      className="dismiss-dialog report-dialog"
      aria-labelledby={titleId}
      lang={lang}
      dir={dir}
      onCancel={onCancel}
      // Browse's document keys (Escape closes the screen) must not see keys typed here.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <h2 id={titleId} className="dismiss-dialog__title">
        {copy.title}
      </h2>
      <p className="report-dialog__card">
        <bdi>{item.title}</bdi>
      </p>
      {mine.data ? (
        <ReportForm
          itemId={item.id}
          report={mine.data.report}
          copy={copy}
          online={online}
          onClose={onClose}
        />
      ) : (
        <>
          {mine.isError ? (
            <p className="form-error" role="alert">
              {errorMessage(mine.error, copy, copy.loadFailed)}
            </p>
          ) : (
            <p className="muted" role="status">
              {online ? copy.loading : copy.offline}
            </p>
          )}
          <div className="dismiss-dialog__buttons">
            <Button icon="close" label={copy.cancel} variant="ghost" onClick={onClose} />
          </div>
        </>
      )}
    </dialog>
  );
}

/** Mounted once the open report is known, so it seeds the fields and a refetch can't overwrite typing. */
function ReportForm({
  itemId,
  report,
  copy,
  online,
  onClose,
}: {
  itemId: string;
  report: MyReport | null;
  copy: ReportCopy;
  online: boolean;
  onClose: () => void;
}): ReactElement {
  const initial = useRef<HTMLInputElement>(null);
  const name = useId();
  const noteId = useId();
  const counterId = useId();
  const [reason, setReason] = useState<ReportReason | null>(report?.reason ?? null);
  const [note, setNote] = useState(report?.note ?? '');
  const submit = useSubmitReport(itemId);
  const withdraw = useWithdrawReport(itemId);

  useEffect(() => initial.current?.focus(), []);

  const length = codePointLength(note.trim());
  const tooLong = length > REPORT_NOTE_MAX;
  const input = reportInputSchema.safeParse({ reason, note });
  const offline = online ? null : copy.offline;
  const busy = submit.isPending || withdraw.isPending;
  const error = submit.error ?? withdraw.error;

  const done = (message: string) => {
    showToast({ message });
    onClose();
  };

  const send = () => {
    if (!input.success) return;
    withdraw.reset();
    submit.mutate(input.data, { onSuccess: () => done(report ? copy.updated : copy.sent) });
  };

  const remove = () => {
    submit.reset();
    withdraw.mutate(undefined, { onSuccess: () => done(copy.withdrawn) });
  };

  return (
    <div className="report-dialog__form">
      {report && <p className="report-dialog__open">{copy.alreadyReported}</p>}
      <fieldset className="segmented report-dialog__reasons" disabled={busy}>
        <legend className="segmented__legend">{copy.reasonLegend}</legend>
        <div className="segmented__options">
          {REPORT_REASONS.map((value) => (
            <label key={value} className="segmented__option">
              <input
                ref={value === (report?.reason ?? REPORT_REASONS[0]) ? initial : undefined}
                type="radio"
                name={name}
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
              />
              <span>{copy.reasons[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label className="field__label" htmlFor={noteId}>
          {reason === 'other' ? copy.noteRequired : copy.noteOptional}
        </label>
        <textarea
          id={noteId}
          rows={3}
          dir="auto"
          value={note}
          disabled={busy}
          aria-invalid={tooLong ? true : undefined}
          aria-describedby={counterId}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
        <p id={counterId} className={tooLong ? 'field__error' : 'field__hint'}>
          {length}/{REPORT_NOTE_MAX}
        </p>
        {tooLong && (
          <p className="field__error" role="alert">
            {copy.noteTooLong(REPORT_NOTE_MAX)}
          </p>
        )}
      </div>
      <div className="field-group">
        <p className="muted">{offline ?? copy.privacy}</p>
        {error && (
          <p className="form-error" role="alert">
            {errorMessage(error, copy)}
          </p>
        )}
        <div className="dismiss-dialog__buttons">
          <Button
            icon="send"
            label={report ? copy.update : copy.send}
            disabledReason={
              offline ??
              (!reason ? copy.chooseReason : input.success || tooLong ? null : copy.addNote)
            }
            disabled={busy || tooLong}
            onClick={send}
          />
          <Button icon="close" label={copy.cancel} variant="ghost" onClick={onClose} />
          {report && (
            <Button
              icon="trash"
              label={copy.withdraw}
              variant="ghost"
              disabledReason={offline}
              disabled={busy}
              onClick={remove}
            />
          )}
        </div>
      </div>
    </div>
  );
}
