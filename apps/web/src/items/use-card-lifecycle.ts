import { useQueryClient } from '@tanstack/react-query';
import type { Deck, Item } from '@gobbit/shared';
import { can } from '@gobbit/shared/authz';
import {
  expectedItem,
  INVERSE,
  runLifecycle,
  useLifecycle,
  type LifecycleAction,
} from '../api/item-lifecycle';
import { lifecycleErrorMessage } from '../api/problem-messages';
import { ITEMS_COPY } from './items-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { showToast } from '../ui/toast-store';

// English for callers not yet keyed by language (cards/); keyed copy lives in ITEMS_COPY
export const DELETE_CONFIRM = ITEMS_COPY.en.deleteConfirm;

export const LIFECYCLE_LABEL: Record<LifecycleAction, string> = ITEMS_COPY.en.lifecycleLabel;

/** Archive and delete offer Undo (D146); restore and undelete are themselves the undo. */
const OFFERS_UNDO: ReadonlySet<LifecycleAction> = new Set(['archive', 'delete']);

/** Which actions `role` gets for a card in this state; proposals belong to review. */
export function availableActions(item: Item, role: Deck['role']): LifecycleAction[] {
  if (item.status === 'proposed') return [];
  if (item.deletedAt !== undefined) return can(role, 'item.delete') ? ['undelete'] : [];

  const actions: LifecycleAction[] = [];
  if (can(role, 'item.archive')) actions.push(item.status === 'archived' ? 'restore' : 'archive');
  if (can(role, 'item.delete')) actions.push('delete');
  return actions;
}

/**
 * FR-014 / D146 (moved from CardActions in 024): run a lifecycle action optimistically, toast
 * the result with Undo, and confirm a delete first. `onDone` runs once the action was sent,
 * e.g. the card page returns to the deck after archive or delete.
 */
export function useCardLifecycle({
  item,
  deckSlug,
  onDone,
}: {
  item: Item;
  deckSlug: string;
  onDone?: (action: LifecycleAction) => void;
}): { run: (action: LifecycleAction) => void; isPending: boolean } {
  const frame = useFrameLanguage();
  const copy = ITEMS_COPY[frame];
  const qc = useQueryClient();
  const lifecycle = useLifecycle();

  function fail(action: LifecycleAction, error: unknown): void {
    showToast({ message: lifecycleErrorMessage(error, copy.lifecycleFailed[action], frame) });
  }

  function undo(action: LifecycleAction): void {
    const inverse = INVERSE[action];
    const change = { item: expectedItem(item, action), deckSlug, action: inverse };
    runLifecycle(qc, change).catch((error: unknown) => fail(inverse, error));
  }

  function run(action: LifecycleAction): void {
    if (action === 'delete' && !window.confirm(copy.deleteConfirm)) return;

    // mutateAsync: the failure toast still shows after the card view has unmounted
    lifecycle
      .mutateAsync({ item, deckSlug, action })
      .catch((error: unknown) => fail(action, error));
    showToast({
      message: copy.lifecycleDone[action],
      action: OFFERS_UNDO.has(action)
        ? { label: copy.undo, onAction: () => undo(action) }
        : undefined,
    });
    onDone?.(action);
  }

  return { run, isPending: lifecycle.isPending };
}
