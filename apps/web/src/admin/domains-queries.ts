import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminDeckList } from '@gobbit/shared';
import type { AdminDomain } from '@gobbit/shared/deck-domain';
import { api, unwrap } from '../api/client';
import { queryKeys } from '../api/query-keys';

export type DomainList = {
  configured: boolean;
  cnameTarget: string | null;
  domains: AdminDomain[];
};

/** 062: `GET /admin/domains`; never persisted (see `persist.ts`). */
export const domainsQuery = () =>
  queryOptions({
    queryKey: queryKeys.adminDomains,
    queryFn: ({ signal }): Promise<DomainList> => unwrap(api.GET('/admin/domains', { signal })),
    refetchOnWindowFocus: 'always',
  });

/** 062: decks that can take a domain (communal and shared); fetched once the form shows. */
export function useDomainDecks() {
  return useQuery({
    queryKey: queryKeys.adminDomainDecks,
    queryFn: (): Promise<AdminDeckList> =>
      unwrap(api.GET('/admin/decks', { params: { query: { for: 'domain' } } })),
  });
}

/** Assign, re-check or remove a deck's domain; the list refreshes behind each. */
export function useDomainActions() {
  const qc = useQueryClient();
  const onSettled = () => qc.invalidateQueries({ queryKey: queryKeys.adminDomains });
  return {
    assign: useMutation({
      mutationFn: (body: { deckId: string; hostname: string }): Promise<AdminDomain> =>
        unwrap(api.POST('/admin/domains', { body })),
      onSettled,
    }),
    check: useMutation({
      mutationFn: (id: string): Promise<AdminDomain> =>
        unwrap(api.POST('/admin/domains/{id}/check', { params: { path: { id } } })),
      onSettled,
    }),
    restore: useMutation({
      mutationFn: (id: string): Promise<AdminDomain> =>
        unwrap(api.POST('/admin/domains/{id}/restore', { params: { path: { id } } })),
      onSettled,
    }),
    remove: useMutation({
      mutationFn: (id: string): Promise<void> =>
        unwrap(api.DELETE('/admin/domains/{id}', { params: { path: { id } } })),
      onSettled,
    }),
  };
}
