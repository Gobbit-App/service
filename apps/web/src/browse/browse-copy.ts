import type { Language } from '@gobbit/shared/i18n';

const en = {
  added: 'Added',
  edited: 'Edited',
  published: 'Published',
};

export type BrowseCopy = typeof en;

export const BROWSE_COPY: Record<Language, BrowseCopy> = {
  en,
  he: {
    added: 'נוסף',
    edited: 'נערך',
    published: 'פורסם',
  },
};
