import { isApiError } from '../api/api-error';
import { useOnline } from '../api/offline';
import { useSurveyResponseMutation } from '../api/survey-response';
import { OFFLINE_REASON } from '../cards/CardActionBar';
import { SURVEY_PROBLEM_COPY } from '../api/problem-messages';

export const SURVEY_RESPONSE_FAILED = "Couldn't send your answer.";

export function surveyResponseErrorMessage(err: unknown): string {
  if (!isApiError(err)) return `${SURVEY_RESPONSE_FAILED} Check your connection and try again.`;
  return (
    (err.problem?.type ? SURVEY_PROBLEM_COPY[err.problem.type] : undefined) ??
    err.problem?.detail ??
    SURVEY_RESPONSE_FAILED
  );
}

/** Not optimistic: the server decides closed and already-answered. `offline` is the reason to disable Send, else null. */
export function useSurveyResponse(deckSlug: string, itemId: string) {
  const online = useOnline();
  const mutation = useSurveyResponseMutation(deckSlug, itemId);
  return { ...mutation, offline: online ? null : OFFLINE_REASON };
}
