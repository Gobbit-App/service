// Zod-free so the web can import it without pulling the schema (bundle budget).
export type SurveyRulesPayload = {
  deadline: string | null;
  noDeadline?: boolean;
  resultsOpen: boolean;
};

const passed = (deadline: string | null, now: Date) =>
  deadline !== null && new Date(deadline).getTime() <= now.getTime();

export function surveyResultsVisible(a: {
  payload: SurveyRulesPayload;
  now: Date;
  canManage: boolean;
}): boolean {
  return a.canManage || a.payload.resultsOpen || passed(a.payload.deadline, a.now);
}

export function surveyOpen(a: {
  status: string;
  deletedAt: Date | string | null;
  payload: SurveyRulesPayload;
  now: Date;
}): boolean {
  return a.status === 'published' && a.deletedAt === null && !passed(a.payload.deadline, a.now);
}
