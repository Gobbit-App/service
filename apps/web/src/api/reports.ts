import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { MyReport, ReportInput } from '@gobbit/shared/reports';
import { ApiError } from './api-error';
import { api, unwrap } from './client';
import { queryKeys } from './query-keys';

/** 064: the caller's open report. Fetched fresh on every sheet open and never kept. */
export const myReportQuery = (itemId: string) =>
  queryOptions({
    queryKey: queryKeys.myReport(itemId),
    queryFn: ({ signal }): Promise<{ report: MyReport | null }> =>
      unwrap(api.GET('/items/{id}/report', { params: { path: { id: itemId } }, signal })),
    staleTime: 0,
    gcTime: 0,
  });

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
    // not returned: the sheet closes on success without waiting for the refetch
    onSettled: () => void qc.invalidateQueries({ queryKey: queryKeys.myReport(itemId) }),
  });
}

export function useWithdrawReport(itemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.DELETE('/items/{id}/report', { params: { path: { id: itemId } } })),
    // not returned: the sheet closes on success without waiting for the refetch
    onSettled: () => void qc.invalidateQueries({ queryKey: queryKeys.myReport(itemId) }),
  });
}
