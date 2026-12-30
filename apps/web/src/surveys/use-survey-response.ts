import type { Language } from '@gobbit/shared/i18n';
import { isApiError } from '../api/api-error';
import { useOnline } from '../api/offline';
import { useSurveyResponseMutation } from '../api/survey-response';
import { lifecycleErrorMessage, PROBLEM_COPY, SURVEY_PROBLEM_COPY } from '../api/problem-messages';
import { useFrameLanguage } from '../i18n/reader-frame';
import { UI_COPY } from '../ui/ui-copy';
import { SURVEY_COPY } from './survey-copy';

export function surveyResponseErrorMessage(err: unknown, language: Language): string {
  const failed = SURVEY_COPY[language].sendFailed;
  if (!isApiError(err)) return lifecycleErrorMessage(err, failed, language);
  const type = err.problem?.type;
  if (type && type in SURVEY_PROBLEM_COPY) return PROBLEM_COPY[language].types[type] ?? failed;
  return (language === 'en' ? err.problem?.detail : undefined) ?? failed;
}

/** Not optimistic: the server decides closed and already-answered. `offline` is the reason to disable Send, else null. */
export function useSurveyResponse(deckSlug: string, itemId: string) {
  const online = useOnline();
  const language = useFrameLanguage();
  const mutation = useSurveyResponseMutation(deckSlug, itemId);
  return { ...mutation, offline: online ? null : UI_COPY[language].offlineReason };
}
