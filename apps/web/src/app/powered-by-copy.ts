import type { Language } from '@gobbit/shared/i18n';

const EN = { poweredBy: 'Powered by Gobbit' };

const HE: typeof EN = { poweredBy: 'מופעל על ידי Gobbit' };

export const POWERED_BY_COPY: Record<Language, typeof EN> = { en: EN, he: HE };
