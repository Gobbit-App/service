import type { Language } from '@gobbit/shared/i18n';

/** The fixed list views' names, in the reader language (D590). */
const en = {
  all: 'All',
  favorites: 'Favorites',
  archived: 'Archived',
  links: 'Links to check',
  'to-check': 'Cards to check',
};

const he: typeof en = {
  all: 'הכול',
  favorites: 'מועדפים',
  archived: 'בארכיון',
  links: 'קישורים לבדיקה',
  'to-check': 'כרטיסים לבדיקה',
};

export const VIEW_LABELS: Record<Language, typeof en> = { en, he };
