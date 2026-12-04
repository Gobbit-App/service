import type { Language } from '@gobbit/shared/i18n';

export interface OwnDeckNoteCopy {
  message: string;
  open: string;
  close: string;
  /** Accessible name of the note's region. */
  label: string;
}

export const OWN_DECK_NOTE_COPY: Record<Language, OwnDeckNoteCopy> = {
  en: {
    message:
      'Keep your own cards in a deck only you see, and start decks to share with family and friends.',
    open: 'Open my deck',
    close: 'Got it',
    label: 'Your cards',
  },
  he: {
    message: 'שמרו כרטיסים משלכם בדק שרק אתם רואים, והתחילו דקים לשתף עם משפחה וחברים.',
    open: 'פתיחת הדק שלי',
    close: 'הבנתי',
    label: 'הכרטיסים שלכם',
  },
};
