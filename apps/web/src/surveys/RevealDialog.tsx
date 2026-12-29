import { useEffect, useId, useRef, type ReactElement, type SyntheticEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Item } from '@gobbit/shared';
import { api, unwrap } from '../api/client';
import { useOnline } from '../api/offline';
import { lifecycleErrorMessage } from '../api/problem-messages';
import { queryKeys } from '../api/query-keys';
import { REPORT_COPY } from '../cards/report-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { UI_COPY } from '../ui/ui-copy';
import { SURVEY_COPY } from './survey-copy';
import '../reminders/reminders.css';

/** 056 (D522): the reveal is a payload PATCH, resultsOpen false to true. Closed with the deadline still ahead. */
export function canRevealResults(item: Item, now: Date = new Date()): boolean {
  const { deadline, resultsOpen } = item.payload as {
    deadline?: string | null;
    resultsOpen?: boolean;
  };
  return (
    item.type === 'survey' &&
    item.deletedAt === undefined &&
    item.status === 'published' &&
    resultsOpen !== true &&
    !!deadline &&
    new Date(deadline).getTime() > now.getTime()
  );
}

/** Same shell as DismissDialog; mount it only while asking. */
export function RevealDialog({
  item,
  deckSlug,
  onClose,
}: {
  item: Item;
  deckSlug: string;
  onClose: () => void;
}): ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const online = useOnline();
  const language = useFrameLanguage();
  const copy = SURVEY_COPY[language];
  const qc = useQueryClient();
  const reveal = useMutation({
    mutationFn: async () => {
      const next = await unwrap(
        api.PATCH('/items/{id}', {
          params: { path: { id: item.id } },
          body: { payload: { ...item.payload, resultsOpen: true } },
        }),
      );
      qc.setQueryData(queryKeys.item(item.id), next);
      await qc.invalidateQueries({ queryKey: queryKeys.deckItemLists(deckSlug) });
    },
    onSuccess: onClose,
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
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
    <dialog ref={ref} className="dismiss-dialog" aria-labelledby={titleId} onCancel={onCancel}>
      <div className="dismiss-dialog__body">
        <h2 id={titleId} className="dismiss-dialog__title">
          {copy.revealConfirm}
        </h2>
        {reveal.isError && (
          <p className="form-error" role="alert">
            {lifecycleErrorMessage(reveal.error, copy.revealFailed, language)}
          </p>
        )}
        <ButtonRow>
          <Button
            icon="check"
            label={copy.showResults}
            disabledReason={online ? null : UI_COPY[language].offlineReason}
            disabled={reveal.isPending}
            onClick={() => reveal.mutate()}
          />
          <Button
            icon="close"
            label={REPORT_COPY[language].cancel}
            variant="ghost"
            onClick={onClose}
          />
        </ButtonRow>
      </div>
    </dialog>
  );
}
