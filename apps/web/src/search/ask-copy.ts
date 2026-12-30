import type { Language } from '@gobbit/shared/i18n';
import { isApiError } from '../api/api-error';
import { isNetworkError } from '../api/network-state';

const en = {
  hint: 'Ask a question and get an answer from the cards in this deck.',
  thinking: 'Thinking…',
  failed: "Couldn't answer",
  nothing: 'Nothing in this deck answers that',
  sources: 'Sources',
  rateLimited: "You've asked a lot this hour — try again later.",
  unavailable: 'Ask is unavailable right now.',
  timeout: 'That took too long — try again.',
  offline: 'Ask needs a connection.',
  generic: 'Something went wrong asking that.',
};

const he: typeof en = {
  hint: 'שאלו שאלה וקבלו תשובה מהכרטיסים שבדק הזה.',
  thinking: 'בחשיבה…',
  failed: 'לא הצלחנו לענות',
  nothing: 'אין בדק הזה תשובה לשאלה',
  sources: 'מקורות',
  rateLimited: 'שאלתם הרבה בשעה האחרונה. נסו שוב מאוחר יותר.',
  unavailable: 'אי אפשר לשאול שאלות כרגע.',
  timeout: 'זה לקח יותר מדי זמן. נסו שוב.',
  offline: 'שאלה דורשת חיבור לאינטרנט.',
  generic: 'משהו השתבש בשאלה הזאת.',
};

export const ASK_COPY: Record<Language, typeof en> = { en, he };

/** Maps an ask failure to user-facing copy. Status checks run before the network check. */
export function askErrorCopy(error: unknown, language: Language = 'en'): string {
  const copy = ASK_COPY[language];
  if (isApiError(error)) {
    if (error.status === 429) return copy.rateLimited;
    if (error.status === 503) return copy.unavailable;
    if (error.status === 504) return copy.timeout;
  }

  return isNetworkError(error) ? copy.offline : copy.generic;
}
