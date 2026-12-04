import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from './client';

/** `GET /items/{id}/survey-results`: the Other texts, fetched only when the reader asks. */
export function useSurveyResults(itemId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['survey-results', itemId] as const,
    enabled,
    queryFn: () =>
      unwrap(api.GET('/items/{id}/survey-results', { params: { path: { id: itemId } } })),
  });
}
