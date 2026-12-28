import type { Language } from '@gobbit/shared/i18n';
import type { ItemFilter } from '../api/query-keys';

type Entry = { title: string; body: string };

const en = {
  favorites: { title: 'No favorites yet', body: 'Tap the star on a card to keep it here.' },
  archived: { title: 'Nothing archived', body: 'Archived cards show up here.' },
  links: { title: 'No links to check', body: 'Links that may be dead or changed show up here.' },
  'to-check': {
    title: 'Nothing to check',
    body: 'No cards are due. Cards not checked for six months show up here.',
  },
  deleted: { title: 'Nothing deleted', body: 'Deleted cards stay here for 30 days.' },
  upcoming: {
    title: 'Nothing upcoming',
    body: 'Reminders that are not showing yet are listed here.',
  },
  category: { title: 'No cards here yet', body: 'This category has no cards yet.' },
  all: { title: 'No cards yet', body: 'Cards added to this deck will show up here.' },
} satisfies Record<ItemFilter['kind'], Entry>;

export type EmptyCopy = typeof en;

export const EMPTY_COPY: Record<Language, EmptyCopy> = {
  en,
  he: {
    favorites: { title: 'אין עדיין מועדפים', body: 'הקישו על הכוכב בכרטיס כדי לשמור אותו כאן.' },
    archived: { title: 'אין כרטיסים בארכיון', body: 'כרטיסים שהועברו לארכיון יופיעו כאן.' },
    links: { title: 'אין קישורים לבדיקה', body: 'קישורים שאולי מתים או השתנו יופיעו כאן.' },
    'to-check': {
      title: 'אין כרטיסים לבדיקה',
      body: 'אין כרגע מה לבדוק. כרטיסים שלא נבדקו שישה חודשים יופיעו כאן.',
    },
    deleted: { title: 'אין כרטיסים שנמחקו', body: 'כרטיסים שנמחקו נשארים כאן במשך 30 יום.' },
    upcoming: { title: 'אין תזכורות קרובות', body: 'תזכורות שעדיין לא מוצגות מופיעות כאן.' },
    category: { title: 'אין עדיין כרטיסים כאן', body: 'בקטגוריה הזו אין עדיין כרטיסים.' },
    all: { title: 'אין עדיין כרטיסים', body: 'כרטיסים שיתווספו לדק הזה יופיעו כאן.' },
  },
};

/** What an empty list says, per view. */
export function emptyListCopy(filter: ItemFilter, language: Language = 'en'): Entry {
  return EMPTY_COPY[language][filter.kind];
}
