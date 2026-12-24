import type { Language } from '@gobbit/shared/i18n';

const EN = {
  intro: 'We’ll email you a link to set your password.',
  /** `{email}` marks where the address goes. */
  sent: 'A link to set your password is on its way to {email}.',
  offline: 'You’re offline',
};

const HE: typeof EN = {
  intro: 'נשלח אליכם באימייל קישור להגדרת סיסמה.',
  sent: 'קישור להגדרת סיסמה בדרך אל {email}.',
  offline: 'אין חיבור לרשת',
};

export const PASSWORD_COPY: Record<Language, typeof EN> = { en: EN, he: HE };
