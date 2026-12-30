import { useState, type ReactElement } from 'react';
import type { Deck, IngestToken } from '@gobbit/shared';
import { useRevokeIngestToken } from '../api/ingest-tokens';
import { problemMessages } from '../api/problem-messages';
import { useFrameLanguage } from '../i18n/reader-frame';
import { lastUsedLabel, tokenScope } from './ingest-token-view';
import { SETTINGS_COPY } from './settings-copy';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';

/** Live tokens; revoking asks once more, since a revoked token can't be restored. */
export function TokenList({
  tokens,
  decks,
}: {
  tokens: readonly IngestToken[];
  decks: readonly Deck[];
}): ReactElement {
  const language = useFrameLanguage();
  const copy = SETTINGS_COPY[language].tokens;
  const revoke = useRevokeIngestToken();
  const [confirming, setConfirming] = useState<string | null>(null);

  if (tokens.length === 0) return <p className="muted">{copy.empty}</p>;

  return (
    <>
      <ul className="token-list" aria-label={copy.title}>
        {tokens.map((token) => (
          <li key={token.id} className="token-list__item">
            <div>
              <strong dir="auto">{token.label}</strong> <code dir="ltr">{token.prefix}…</code>
              <p className="muted">
                {tokenScope(token, decks, language)} ·{' '}
                {lastUsedLabel(token.lastUsedAt, undefined, language)}
              </p>
            </div>
            {confirming === token.id ? (
              <ButtonRow>
                <Button
                  icon="trash"
                  label={copy.revokeForGood}
                  variant="danger"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(token.id, { onSettled: () => setConfirming(null) })}
                />
                <Button
                  icon="close"
                  label={copy.keep}
                  variant="ghost"
                  onClick={() => setConfirming(null)}
                />
              </ButtonRow>
            ) : (
              <Button
                icon="trash"
                label={copy.revoke}
                variant="danger"
                aria-label={copy.revokeNamed(token.label)}
                onClick={() => setConfirming(token.id)}
              />
            )}
          </li>
        ))}
      </ul>
      {revoke.isError && (
        <div className="form-error" role="alert">
          {(language === 'en' ? problemMessages(revoke.error) : [copy.revokeFailed]).map(
            (message) => (
              <p key={message}>{message}</p>
            ),
          )}
        </div>
      )}
    </>
  );
}
