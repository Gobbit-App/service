import type { Language } from '@gobbit/shared/i18n';
import type { SavedLabel } from '@gobbit/shared/saved';
import { BROWSE_COPY } from '../browse/browse-copy';
import { CARD_COPY } from '../cards/card-copy';
import { TYPE_LABELS } from '../editor/composer/type-tiles';
import { NOTIFICATIONS_COPY } from '../notifications/notifications-copy';
import { VIEW_LABELS } from '../ui/deck-views-copy';
import { UI_COPY } from '../ui/ui-copy';

type Filter = { name: string; emptyTitle: string; emptyBody: string };

const en = {
  types: TYPE_LABELS,
  filterGroup: 'Filter',
  filters: {
    all: {
      name: VIEW_LABELS.en.all,
      emptyTitle: 'Nothing saved yet',
      emptyBody: 'Tap Favorite, Like or Useful on a card to find it here.',
    },
    favorite: {
      name: VIEW_LABELS.en.favorites,
      emptyTitle: 'Nothing under Favorites yet',
      emptyBody: 'Tap Favorite on a card to find it here.',
    },
    like: {
      name: 'Liked',
      emptyTitle: 'Nothing under Liked yet',
      emptyBody: 'Tap Like on a card to find it here.',
    },
    useful: {
      name: 'Useful',
      emptyTitle: 'Nothing under Useful yet',
      emptyBody: 'Tap Useful on a card to find it here.',
    },
  } as Record<SavedLabel | 'all', Filter>,
  marks: { favorite: UI_COPY.en.favorite, like: 'Liked', useful: 'Useful' } as Record<
    SavedLabel,
    string
  >,
  loading: 'Loading Saved…',
  offline: "You're offline. Saved needs a connection the first time.",
  loadFailed: "Couldn't load Saved.",
  stale: NOTIFICATIONS_COPY.en.stale,
  updateFailed: "Couldn't update the list.",
  moreFailed: "Couldn't load more.",
};

const he: typeof en = {
  types: BROWSE_COPY.he.types,
  filterGroup: 'סינון',
  filters: {
    all: {
      name: VIEW_LABELS.he.all,
      emptyTitle: 'אין עדיין כרטיסים שמורים',
      emptyBody: `הקישו על הכוכב, על "${CARD_COPY.he.like}" או על "${CARD_COPY.he.useful}" בכרטיס כדי למצוא אותו כאן.`,
    },
    favorite: {
      name: VIEW_LABELS.he.favorites,
      emptyTitle: 'אין עדיין מועדפים',
      emptyBody: 'הקישו על הכוכב בכרטיס כדי למצוא אותו כאן.',
    },
    like: {
      name: 'אהבתי',
      emptyTitle: 'אין עדיין כרטיסים שאהבתם',
      emptyBody: `הקישו על "${CARD_COPY.he.like}" בכרטיס כדי למצוא אותו כאן.`,
    },
    useful: {
      name: 'שימושי',
      emptyTitle: 'אין עדיין כרטיסים שסימנתם כשימושיים',
      emptyBody: `הקישו על "${CARD_COPY.he.useful}" בכרטיס כדי למצוא אותו כאן.`,
    },
  },
  marks: { favorite: UI_COPY.he.favorite, like: CARD_COPY.he.like, useful: CARD_COPY.he.useful },
  loading: 'השמורים בטעינה…',
  offline: 'אין חיבור לרשת. בפעם הראשונה, מסך השמורים דורש חיבור.',
  loadFailed: 'לא הצלחנו לטעון את השמורים.',
  stale: NOTIFICATIONS_COPY.he.stale,
  updateFailed: 'לא הצלחנו לעדכן את הרשימה.',
  moreFailed: 'לא הצלחנו לטעון עוד כרטיסים.',
};

export const SAVED_COPY: Record<Language, typeof en> = { en, he };
