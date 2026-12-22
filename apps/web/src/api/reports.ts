import { queryOptions, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { CloseReports, MyReport, ReportInput, ReportsList } from '@gobbit/shared/reports';
import { ApiError } from './api-error';
import { api, unwrap } from './client';
import { queryKeys, REVIEW_KEY } from './query-keys';

/** 064: the caller's open report. Fetched fresh on every sheet open and never kept. */
export const myReportQuery = (itemId: string) =>
  queryOptions({
    queryKey: queryKeys.myReport(itemId),
    queryFn: ({ signal }): Promise<{ report: MyReport | null }> =>
      unwrap(api.GET('/items/{id}/report', { params: { path: { id: itemId } }, signal })),
    staleTime: 0,
    gcTime: 0,
  });

/** A curator may report their own deck's card, so the review area goes stale too. */
function refreshMine(qc: QueryClient, itemId: string): void {
  void qc.invalidateQueries({ queryKey: queryKeys.myReport(itemId) });
  void qc.invalidateQueries({ queryKey: [REVIEW_KEY] });
}

export function useSubmitReport(itemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: ReportInput) => {
      const result = await api.PUT('/items/{id}/report', {
        params: { path: { id: itemId } },
        body,
      });
      // unwrap drops headers, and only Retry-After says when the member can report again.
      if (result.response.status === 429) {
        throw new ApiError(429, {
          retryAfter: Number(result.response.headers.get('Retry-After')),
        });
      }
      return unwrap(Promise.resolve(result));
    },
    // not awaited: the sheet closes on success without waiting for the refetch
    onSettled: () => refreshMine(qc, itemId),
  });
}

export function useWithdrawReport(itemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.DELETE('/items/{id}/report', { params: { path: { id: itemId } } })),
    // not awaited: the sheet closes on success without waiting for the refetch
    onSettled: () => refreshMine(qc, itemId),
  });
}

/** 064: the deck's open reports, grouped by card (curators). */
export const deckReportsQuery = (deckSlug: string) =>
  queryOptions({
    queryKey: queryKeys.reports(deckSlug),
    queryFn: ({ signal }): Promise<ReportsList> =>
      unwrap(api.GET('/decks/{id}/reports', { params: { path: { id: deckSlug } }, signal })),
    refetchOnWindowFocus: 'always',
  });

export function useCloseReports(deckSlug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, outcome }: { itemId: string } & CloseReports) =>
      unwrap(
        api.POST('/items/{id}/reports/close', {
          params: { path: { id: itemId } },
          body: { outcome },
        }),
      ),
    // returned, so the buttons stay busy until the row is gone; also covers a 409
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.review(deckSlug) }),
  });
}
