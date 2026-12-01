/** Fields of a survey payload strangers may see (D525); `resultsOpen` and `showToVisitors` stay server-side. */
export interface SurveyPublicPayload {
  answers: string[];
  multi: boolean;
  allowOther: boolean;
  deadline?: string;
  noDeadline?: boolean;
}

export function surveyPublicPayload(payload: SurveyPublicPayload): SurveyPublicPayload {
  const out: SurveyPublicPayload = {
    answers: payload.answers,
    multi: payload.multi,
    allowOther: payload.allowOther,
  };
  if (payload.deadline !== undefined) out.deadline = payload.deadline;
  if (payload.noDeadline !== undefined) out.noDeadline = payload.noDeadline;
  return out;
}
