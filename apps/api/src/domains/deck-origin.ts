import type { Env } from '../env';
import type { PublicOrigin } from '../public/public-url';
import type { DeckDomainsRepo } from '../repositories/deck-domains.repo';

/** The origin links for a deck use; `domainId` is set only on its own host. */
export type DeckOrigin = PublicOrigin & { domainId?: string };
export type DeckOriginOf = (deckId: string) => Promise<DeckOrigin>;

/**
 * D607/FR-014: the deck's active host, else the main origin. Built from the stored hostname plus
 * APP_URL's scheme and port, never from a request Host; pending or failed domains do not count.
 */
export function createDeckOrigin(
  env: Pick<Env, 'APP_URL' | 'API_URL'>,
  domains: Pick<DeckDomainsRepo, 'findByDeck'>,
): DeckOriginOf {
  const main = env.APP_URL ?? env.API_URL;
  const app = new URL(main);
  return async (deckId) => {
    const d = await domains.findByDeck(deckId);
    if (d?.status !== 'active') return { url: main, deckHost: false };
    return {
      url: `${app.protocol}//${d.hostname}${app.port ? `:${app.port}` : ''}`,
      deckHost: true,
      domainId: d.id,
    };
  };
}
