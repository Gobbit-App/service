export const LANGUAGES = ['en', 'he'] as const;
export type Language = (typeof LANGUAGES)[number];

export interface Frame {
  lang: string;
  dir: 'ltr' | 'rtl';
  locale: string;
  dateLocale: string;
}

const FRAMES: Record<Language, Frame> = {
  en: { lang: 'en', dir: 'ltr', locale: 'en_US', dateLocale: 'en-GB' },
  he: { lang: 'he', dir: 'rtl', locale: 'he_IL', dateLocale: 'he-IL' },
};

export function frameOf(language: Language): Frame {
  return FRAMES[language];
}
