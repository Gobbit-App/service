import type { Language } from '@gobbit/shared/i18n';
import { authErrorCopy, type AuthErrorReason } from './auth-error-copy';

type HostReason = Extract<
  AuthErrorReason,
  'invalid' | 'used' | 'expired' | 'wrong_host' | 'not_member' | 'unknown'
>;
interface Copy {
  title: string;
  body: string;
}

const HE: Record<HostReason, Copy> = {
  invalid: { title: 'הקישור לא עובד', body: 'קישור הכניסה אינו תקין. בקשו קישור חדש.' },
  used: {
    title: 'הקישור כבר נוצל',
    body: 'כל קישור כניסה עובד פעם אחת. בקשו קישור חדש.',
  },
  expired: {
    title: 'תוקף הקישור פג',
    body: 'קישורי כניסה תקפים ל-15 דקות. בקשו קישור חדש.',
  },
  wrong_host: {
    title: 'הקישור מיועד לכתובת אחרת',
    body: 'קישור הכניסה עובד רק באתר שעבורו נוצר. בקשו קישור חדש.',
  },
  not_member: {
    title: 'אינכם חברים בחפיסה הזו',
    body: 'לכתובת האימייל הזו אין גישה לחפיסה. בקשו מבעלי החפיסה להזמין אתכם.',
  },
  unknown: { title: 'הכניסה נכשלה', body: 'משהו השתבש. בקשו קישור חדש.' },
};

const HE_TRY_AGAIN = 'נסו שוב';

/** On a deck host only these reasons can happen; the rest read as the generic failure. */
const HOST_REASONS: readonly AuthErrorReason[] = Object.keys(HE) as HostReason[];

export function authErrorHostCopy(
  reason: AuthErrorReason,
  language: Language,
): Copy & { tryAgain: string } {
  const r = (HOST_REASONS.includes(reason) ? reason : 'unknown') as HostReason;
  return language === 'he'
    ? { ...HE[r], tryAgain: HE_TRY_AGAIN }
    : { ...authErrorCopy(r), tryAgain: 'Try again' };
}
