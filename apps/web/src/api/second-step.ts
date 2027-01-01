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

/** What a pending session can pass with. */
export const secondStepOfferQuery = () =>
  queryOptions({
    queryKey: queryKeys.secondStepOffer,
    queryFn: ({ signal }) => unwrap(api.GET('/auth/second-step', { signal })),
  });

export const confirmApp = (code: string) =>
  timed(api.POST('/me/second-step/app/confirm', { body: { code } }));

/** Like `unwrap`, but a 429 carries `retryAt` on its problem. */
export async function timed<T>(
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  try {
    return await unwrap(request);
  } catch (error) {
    // unwrap drops headers, and only Retry-After says when to try again.
    if (!isApiError(error) || error.status !== 429) throw error;
    const seconds = Number((await request).response.headers.get('Retry-After'));
    throw new ApiError(429, { retryAt: Date.now() + seconds * 1000 });
  }
}
