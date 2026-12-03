import type { Logger } from '../lib/logger';
import type { SurveyDecision } from '../ai/extract-survey';

/** D529: the decision event for a share that was tried as a survey. */
export const SURVEY_EXTRACT_EVENT = 'ingest.survey_extract';

/** D529: logs what the extraction decided about a survey; ids and closed sets only. */
export function logSurveyExtract(
  log: Pick<Logger, 'info'>,
  ids: { jobId: string; deckId: string; userId: string; itemId: string },
  decision: SurveyDecision,
): void {
  log.info(
    { event: SURVEY_EXTRACT_EVENT, ...decision, ...ids },
    decision.outcome === 'survey_proposed'
      ? 'share proposed as a survey'
      : 'share not proposed as a survey',
  );
}
