import type { Language } from '@gobbit/shared/i18n';

export interface SecondStepNoteCopy {
  message: string;
  setUp: string;
  /** Accessible name of the note's region. */
  label: string;
}

export const SECOND_STEP_NOTE_COPY: Record<Language, SecondStepNoteCopy> = {
  en: {
    message: 'Deck tools are off until you set up a second step.',
    setUp: 'Set up',
    label: 'Second step',
  },
  he: {
    message: 'כלי הדק כבויים עד שתגדירו שלב שני.',
    setUp: 'הגדרה',
    label: 'שלב שני',
  },
};
