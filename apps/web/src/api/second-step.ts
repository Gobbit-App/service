import { queryOptions } from '@tanstack/react-query';
import type { SecondStepStatus } from '@gobbit/shared';
import { ApiError, isApiError } from './api-error';
import { api, unwrap } from './client';
import { queryKeys } from './query-keys';

/** 072: which methods are in place. Holds no secret, so it may be persisted. */
export const secondStepQuery = () =>
  queryOptions({
    queryKey: queryKeys.secondStep,
    queryFn: ({ signal }): Promise<SecondStepStatus> =>
      unwrap(api.GET('/me/second-step', { signal })),
  });

export async function confirmApp(code: string) {
  const request = api.POST('/me/second-step/app/confirm', { body: { code } });
  try {
    return await unwrap(request);
  } catch (error) {
    // unwrap drops headers, and only Retry-After says when to try again.
    if (!isApiError(error) || error.status !== 429) throw error;
    const seconds = Number((await request).response.headers.get('Retry-After'));
    throw new ApiError(429, { retryAt: Date.now() + seconds * 1000 });
  }
}
