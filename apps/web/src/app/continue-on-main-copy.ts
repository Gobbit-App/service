import type { Language } from '@gobbit/shared/i18n';

const EN = {
  message: 'This is done on the main Gobbit site, where your account lives.',
  continue: 'Continue on Gobbit',
};

const HE: typeof EN = {
  message: 'את זה עושים באתר Gobbit הראשי, שם נמצא החשבון שלכם.',
  continue: 'המשך ל-Gobbit',
};

export const CONTINUE_ON_MAIN_COPY: Record<Language, typeof EN> = { en: EN, he: HE };
