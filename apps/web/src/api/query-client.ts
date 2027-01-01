import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { showContinueOnMain } from '../app/ContinueOnMain';
import { isApiError, isNotSetUp, isUnauthorized } from './api-error';
import { queryKeys } from './query-keys';

/** D56: persisted data lives for a week, so the in-memory cache must keep it as long. */
export const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const MAX_RETRIES = 2;

/** Retry network failures and 5xx; a 4xx answer won't change by asking again. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isApiError(error) && error.status > 0 && error.status < 500) return false;
  return failureCount < MAX_RETRIES;
}

/** Why the server wants the second step; `not_set_up` is answered where the action was. */
export type SecondStepReason = 'pending' | 'not_fresh';

/** D66: any 401 (query or mutation) hands control to `onUnauthorized`; D731: a second step to `onSecondStep`. */
export function createAppQueryClient(
  onUnauthorized: () => void,
  onSecondStep?: (reason: SecondStepReason) => void,
): QueryClient {
  const onError = (error: unknown) => {
    if (isNotSetUp(error)) {
      // The role in force changed. Deck list and deck only: a child query may be the refused one.
      void client.invalidateQueries({
        predicate: ({ queryKey }) => queryKey[0] === queryKeys.decks[0] && queryKey.length <= 2,
      });
    }
    if (isUnauthorized(error)) onUnauthorized();
    const problem = isApiError(error) ? error.problem : null;
    if (problem?.type === '/problems/account-action' && typeof problem.mainUrl === 'string') {
      showContinueOnMain(problem.mainUrl);
    }
    if (problem?.type === '/problems/second-step-required') {
      const { reason } = problem;
      if (reason === 'pending' || reason === 'not_fresh') onSecondStep?.(reason);
    }
  };

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: CACHE_MAX_AGE_MS,
        retry: shouldRetry,
      },
      mutations: { retry: false },
    },
  });
  return client;
}
