import { useState, type ReactElement } from 'react';
import type { Deck, IngestToken, IngestTokenCreated } from '@gobbit/shared';
import { INGEST_TOKENS_MAX } from '@gobbit/shared/ingest-constants';
import { useFrameLanguage } from '../i18n/reader-frame';
import { bindableDecks } from './ingest-token-view';
import { NewTokenForm } from './NewTokenForm';
import { SettingsSection } from './SettingsSection';
import { SETTINGS_COPY } from './settings-copy';
import { TokenList } from './TokenList';
import { TokenSecret } from './TokenSecret';

/** D99: the user's ingest tokens; a new token's secret is shown once, until dismissed. */
export function TokensSection({
  tokens,
  decks,
  emailDomain,
}: {
  tokens: readonly IngestToken[];
  decks: readonly Deck[];
  emailDomain: string | null;
}): ReactElement {
  const copy = SETTINGS_COPY[useFrameLanguage()].tokens;
  const [created, setCreated] = useState<IngestTokenCreated | null>(null);
  const atMax = tokens.length >= INGEST_TOKENS_MAX;

  return (
    <SettingsSection title={copy.title}>
      {created && (
        <TokenSecret created={created} emailDomain={emailDomain} onDone={() => setCreated(null)} />
      )}
      <TokenList tokens={tokens} decks={decks} />
      {atMax && <p className="muted">{copy.atMax(INGEST_TOKENS_MAX)}</p>}
      <NewTokenForm decks={bindableDecks(decks)} disabled={atMax} onCreated={setCreated} />
    </SettingsSection>
  );
}
