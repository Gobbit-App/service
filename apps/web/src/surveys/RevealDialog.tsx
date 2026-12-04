import { useEffect, useId, useRef, type ReactElement, type SyntheticEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Item } from '@gobbit/shared';
import { api, unwrap } from '../api/client';
import { isApiError } from '../api/api-error';
import { useOnline } from '../api/offline';
import { queryKeys } from '../api/query-keys';
import { Button } from '../ui/buttons/Button';
import '../reminders/reminders.css';

export const REVEAL_CONFIRM = "Show results to everyone now? This can't be undone.";
export const REVEAL_FAILED = "Couldn't show the results.";
export const SHOW_RESULTS_LABEL = 'Show results now';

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
      <h2 id={titleId} className="dismiss-dialog__title">
        {REVEAL_CONFIRM}
      </h2>
      {reveal.isError && (
        <p className="form-error" role="alert">
          {isApiError(reveal.error)
            ? (reveal.error.problem?.detail ?? REVEAL_FAILED)
            : REVEAL_FAILED}
        </p>
      )}
      <div className="dismiss-dialog__buttons">
        <Button
          icon="check"
          label={SHOW_RESULTS_LABEL}
          disabledReason={online ? null : 'needs a connection'}
          disabled={reveal.isPending}
          onClick={() => reveal.mutate()}
        />
        <Button icon="close" label="Cancel" variant="ghost" onClick={onClose} />
      </div>
    </dialog>
  );
}
