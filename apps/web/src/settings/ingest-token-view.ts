import type { Deck, IngestToken } from '@gobbit/shared';
import { can } from '@gobbit/shared/authz';
import type { Language } from '@gobbit/shared/i18n';
import { INGEST_TOKEN_PREFIX } from '@gobbit/shared/ingest-constants';
import { SETTINGS_COPY } from './settings-copy';

/** D104: the email-in address is the token without its `ing_` prefix at the inbound domain. */
export function ingestEmailAddress(token: string, domain: string | null): string | null {
  if (!domain || !token.startsWith(INGEST_TOKEN_PREFIX)) return null;
  return `${token.slice(INGEST_TOKEN_PREFIX.length)}@${domain}`;
}

/** Where a token's shares land: its bound deck, else the request's deck or the personal one. */
export function tokenScope(
  token: Pick<IngestToken, 'deckId'>,
  decks: readonly Deck[],
  language: Language = 'en',
): string {
  const copy = SETTINGS_COPY[language].tokens;
  if (token.deckId === null) return copy.unbound;
  const name = decks.find((d) => d.id === token.deckId)?.name;
  return name === undefined ? copy.leftDeck : copy.deckName(name);
}

export function lastUsedLabel(
  lastUsedAt: string | null,
  locale?: string,
  language: Language = 'en',
): string {
  const copy = SETTINGS_COPY[language].tokens;
  if (!lastUsedAt) return copy.neverUsed;
  return copy.lastUsed(new Date(lastUsedAt).toLocaleDateString(locale));
}

/** Decks a token may be bound to: the same roles that can share into them. */
export function bindableDecks(decks: readonly Deck[]): Deck[] {
  return decks.filter((d) => can(d.role, 'item.create'));
}
