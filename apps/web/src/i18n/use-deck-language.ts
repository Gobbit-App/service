import { useQuery } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import type { InvitePreview } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { api, unwrap } from '../api/client';
import { deckQuery } from '../api/queries';
import { queryKeys } from '../api/query-keys';

/** D499: the language of the deck the person is arriving through; English elsewhere. */
export function useDeckLanguage(): { language: Language; pending: boolean } {
  const { routeId, slug, token } = useRouterState({
    select: (s) => {
      const m = s.matches[s.matches.length - 1] as unknown as {
        routeId: string;
        params: { slug?: string };
        search?: { t?: string };
      };
      return { routeId: m.routeId, slug: m.params.slug, token: m.search?.t };
    },
  });
  const inDeck = routeId.startsWith('/d/$slug') && !!slug;
  const onJoin = routeId === '/join' && !!token;
  const deck = useQuery({ ...deckQuery(slug ?? ''), enabled: inDeck, staleTime: Infinity }); // cached deck is enough; settings invalidate it
  const preview = useQuery({
    queryKey: queryKeys.invitePreview(token ?? ''),
    queryFn: ({ signal }): Promise<InvitePreview> =>
      unwrap(api.GET('/invites/preview', { params: { query: { t: token ?? '' } }, signal })),
    retry: false,
    enabled: onJoin,
  });
  const q = inDeck ? deck : onJoin ? preview : null;
  if (!q) return { language: 'en', pending: false };
  return { language: q.data?.language ?? 'en', pending: q.isPending };
}
