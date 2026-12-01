import type { Language } from '@gobbit/shared/i18n';

export interface WelcomeCopy {
  /** `{name}` marks where the isolated deck name goes. */
  title: string;
  /** `{name}` marks where the isolated inviter name goes. */
  invitedBy: string;
  unnamedInviter: string;
  start: string;
  search: string;
  categories: string;
}

export const WELCOME_COPY: Record<Language, WelcomeCopy> = {
  en: {
    title: 'Welcome to {name}',
    invitedBy: '{name} invited you.',
    unnamedInviter: 'A member',
    start: 'Start reading',
    search: 'Search',
    categories: 'Categories',
  },
  he: {
    title: 'ברוכים הבאים אל {name}',
    invitedBy: '{name} הזמין/ה אותך.',
    unnamedInviter: 'חבר/ה',
    start: 'התחלת קריאה',
    search: 'חיפוש',
    categories: 'קטגוריות',
  },
};
