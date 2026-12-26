import type { Deck, Item } from '@gobbit/shared';
import { can } from '@gobbit/shared/authz';
import { isCheckable, isCheckDue } from '@gobbit/shared/last-checked';
import { lazy, Suspense, useState, type ReactElement } from 'react';
import type { LifecycleAction } from '../api/item-lifecycle';
import { linkCheckActions } from '../api/link-checks';
import { useOnline } from '../api/offline';
import { useStillCorrect } from '../api/still-correct';
import { availableActions, useCardLifecycle } from '../items/use-card-lifecycle';
import { useLinkCheckRun } from '../items/use-link-check-run';
import { IconButton } from '../ui/buttons/IconButton';
import { deckHref } from '../ui/chip-order';
import type { IconName } from '../ui/icons/Icon';
import { MoreMenu, type MenuAction } from '../ui/MoreMenu';
import { CardBar, ReaderActions } from './CardBar';
import { EditLink } from './EditLink';
import { DismissDialog } from '../reminders/DismissDialog';
import { canAddToCalendar, downloadEventIcs } from '../event-cards/add-to-calendar';
import { canRevealResults, RevealDialog, SHOW_RESULTS_LABEL } from '../surveys/RevealDialog';
import { showToast } from '../ui/toast-store';
import { useEventMuteToggle } from '../event-cards/use-event-mute-toggle';
import { useFrameLanguage } from '../i18n/reader-frame';
import { UI_COPY } from '../ui/ui-copy';
import { ITEMS_COPY } from '../items/items-copy';
import { CARD_COPY } from './card-copy';
import { REPORT_COPY } from './report-copy';

const ReportSheet = lazy(() => import('./ReportSheet'));

/** English reason; components read `UI_COPY[lang].offlineReason`. */
export const OFFLINE_REASON = UI_COPY.en.offlineReason;

export const DISMISS_LABEL = CARD_COPY.en.dismiss;

/** 037 (D294): the Dismiss action shows for eligible dismissers of a pending, live reminder. */
export function canDismissReminder(item: Item): boolean {
  return (
    item.deletedAt === undefined &&
    item.status === 'published' &&
    item.reminder?.state === 'pending' &&
    item.reminder.canDismiss
  );
}

/** 064 (D632): published, revealed cards of shared and communal decks. */
function canReport(item: Item, kind: Deck['kind']): boolean {
  return (
    kind !== 'personal' &&
    item.status === 'published' &&
    !(item.reminder && new Date(item.reminder.revealAt) > new Date())
  );
}

const LIFECYCLE_ICON: Record<LifecycleAction, IconName> = {
  archive: 'archive',
  restore: 'restore',
  delete: 'trash',
  undelete: 'undo',
};

/** The deck log narrowed to one card (D188). */
export function itemHistoryHref(deckSlug: string, itemId: string): string {
  return `${deckHref(deckSlug, 'log')}?item=${encodeURIComponent(itemId)}`;
}

/**
 * D213: every action for one card, inside the card. The bar shows Edit, Favorite, Share and at
 * most one state action (Restore, Undelete, Check again or a due "Still correct"); the rest go in "More actions".
 * A deleted card only offers Undelete. Offline, server actions stay visible but explain why
 * they do nothing.
 */
export function CardActionBar({
  item,
  deckSlug,
  role,
  deck,
  onDone,
}: {
  item: Item;
  deckSlug: string;
  role: Deck['role'];
  /** 064: without it (deleted lists) there is no "Report a problem". */
  deck?: Pick<Deck, 'kind' | 'language'>;
  onDone?: (action: LifecycleAction) => void;
}): ReactElement {
  const online = useOnline();
  const lifecycle = useCardLifecycle({ item, deckSlug, onDone });
  const linkCheck = useLinkCheckRun(item, deckSlug);
  const stillCorrect = useStillCorrect(deckSlug);
  const lifecycleActions = availableActions(item, role);
  const linkActions = linkCheckActions(item, role);
  const frame = useFrameLanguage();
  const copy = CARD_COPY[frame];
  const items = ITEMS_COPY[frame];
  const offline = online ? null : UI_COPY[frame].offlineReason;
  const [dismissing, setDismissing] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const mute = useEventMuteToggle(item, deckSlug);

  if (item.deletedAt !== undefined) {
    return (
      <CardBar>
        {lifecycleActions.includes('undelete') && (
          <IconButton
            icon="undo"
            label={items.lifecycleLabel.undelete}
            disabledReason={offline}
            disabled={lifecycle.isPending}
            onClick={() => lifecycle.run('undelete')}
          />
        )}
      </CardBar>
    );
  }

  // One state action earns a bar slot: Restore for archived cards, else Check again.
  const barAction = lifecycleActions.find((action) => action === 'restore');
  const checkInBar = !barAction && linkActions.includes('check');
  const canStillCorrect =
    can(role, 'item.publish') && item.status === 'published' && isCheckable(item.type);
  // The DTO's publish date is `verifiedAt`.
  const stillInBar =
    canStillCorrect &&
    !barAction &&
    !checkInBar &&
    isCheckDue({ ...item, publishedAt: item.verifiedAt }, new Date());
  const menu: MenuAction[] = [];
  if (mute) {
    menu.push({
      key: 'mute',
      label: mute.label,
      icon: mute.icon,
      disabledReason: offline,
      onSelect: mute.toggle,
    });
  }
  if (can(role, 'survey.manage') && canRevealResults(item)) {
    menu.push({
      key: 'reveal',
      label: SHOW_RESULTS_LABEL,
      icon: 'eye',
      disabledReason: offline,
      onSelect: () => setRevealing(true),
    });
  }
  if (can(role, 'event.list')) {
    menu.push({
      key: 'history',
      label: copy.history,
      icon: 'history',
      href: itemHistoryHref(deckSlug, item.id),
    });
  }
  if (deck && canReport(item, deck.kind)) {
    menu.push({
      key: 'report',
      label: REPORT_COPY[frame].title,
      icon: 'flag',
      disabledReason: offline,
      onSelect: () => setReporting(true),
    });
  }
  if (canStillCorrect && !stillInBar) {
    menu.push({
      key: 'still-correct',
      label: items.stillCorrect,
      icon: 'check',
      disabledReason: offline,
      onSelect: () => stillCorrect.mutate(item),
    });
  }
  for (const action of linkActions) {
    if (action === 'check' && checkInBar) continue;
    menu.push({
      key: action,
      label: items.linkCheckLabel[action],
      icon: action === 'check' ? 'refresh' : 'bell-off',
      disabledReason: offline,
      onSelect: () => linkCheck.run(action),
    });
  }
  for (const action of lifecycleActions) {
    if (action === barAction) continue;
    menu.push({
      key: action,
      label: items.lifecycleLabel[action],
      icon: LIFECYCLE_ICON[action],
      tone: action === 'delete' ? 'danger' : undefined,
      disabledReason: offline,
      onSelect: () => lifecycle.run(action),
    });
  }

  return (
    <CardBar>
      <EditLink item={item} role={role} />
      <ReaderActions item={item} />
      {canDismissReminder(item) && (
        <IconButton
          icon="check"
          label={copy.dismiss}
          disabledReason={offline}
          onClick={() => setDismissing(true)}
        />
      )}
      {canAddToCalendar(item) && (
        <IconButton
          icon="calendar-plus"
          label={copy.addToCalendar}
          onClick={() =>
            void downloadEventIcs(item).catch(() =>
              showToast({ message: copy.addToCalendarFailed }),
            )
          }
        />
      )}
      {dismissing && (
        <DismissDialog item={item} deckSlug={deckSlug} onClose={() => setDismissing(false)} />
      )}
      {revealing && (
        <RevealDialog item={item} deckSlug={deckSlug} onClose={() => setRevealing(false)} />
      )}
      {reporting && deck && (
        <Suspense fallback={null}>
          <ReportSheet item={item} language={deck.language} onClose={() => setReporting(false)} />
        </Suspense>
      )}
      {barAction && (
        <IconButton
          icon={LIFECYCLE_ICON[barAction]}
          label={items.lifecycleLabel[barAction]}
          disabledReason={offline}
          disabled={lifecycle.isPending}
          onClick={() => lifecycle.run(barAction)}
        />
      )}
      {checkInBar && (
        <IconButton
          icon="refresh"
          label={items.linkCheckLabel.check}
          disabledReason={offline}
          disabled={linkCheck.isPending}
          onClick={() => linkCheck.run('check')}
        />
      )}
      {stillInBar && (
        <IconButton
          icon="check"
          label={items.stillCorrect}
          disabledReason={offline}
          disabled={stillCorrect.isPending}
          onClick={() => stillCorrect.mutate(item)}
        />
      )}
      {menu.length > 0 && <MoreMenu actions={menu} />}
    </CardBar>
  );
}
