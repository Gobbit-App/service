import type { Language } from '@gobbit/shared/i18n';
import { isApiError } from '../api/api-error';
import { isNetworkError } from '../api/network-state';

const en = {
  noAccess: "You don't have access — ask the person who shared it.",
  offline: {
    card: "You're offline and this card isn't saved on this device yet.",
    deck: "You're offline and this deck isn't saved on this device yet.",
  },
  failed: { card: "Couldn't load this card.", deck: "Couldn't load this deck." },
};

const he: typeof en = {
  noAccess: 'אין לכם גישה. בקשו אותה ממי ששיתפו אתכם.',
  offline: {
    card: 'אין חיבור לרשת, והכרטיס הזה עדיין לא נשמר במכשיר הזה.',
    deck: 'אין חיבור לרשת, והדק הזה עדיין לא נשמר במכשיר הזה.',
  },
  failed: { card: 'לא הצלחנו לטעון את הכרטיס הזה.', deck: 'לא הצלחנו לטעון את הדק הזה.' },
};

export const ACCESS_COPY: Record<Language, typeof en> = { en, he };

/** P3.2: copy for a deck or card that failed to load with nothing cached. */
export function accessErrorCopy(error: unknown, what: 'card' | 'deck', language: Language): string {
  const copy = ACCESS_COPY[language];
  if (isApiError(error) && (error.status === 403 || error.status === 404)) return copy.noAccess;
  return isNetworkError(error) ? copy.offline[what] : copy.failed[what];
}

/** Retrying a 403/404 won't help; everything else may. */
export function isRetryable(error: unknown): boolean {
  return !(isApiError(error) && (error.status === 403 || error.status === 404));
}
