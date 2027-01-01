import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { ingestTokensQuery } from '../api/ingest-tokens';
import { isNetworkError } from '../api/network-state';
import { configQuery, decksQuery, meQuery } from '../api/queries';
import { useFrameLanguage } from '../i18n/reader-frame';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { ErrorState, LoadingState } from '../ui/StatusViews';
import { AppearanceSection } from './AppearanceSection';
import { LanguageSection } from './LanguageSection';
import { NotificationsSection } from './NotificationsSection';
import { PrivacySection } from './PrivacySection';
import { SendInSection } from './SendInSection';
import { SettingsSection } from './SettingsSection';
import { SETTINGS_COPY } from './settings-copy';
import { TokensSection } from './TokensSection';

/**
 * D99/D104: what ingest tokens are for and how to use them, then the tokens themselves; platform
 * admins also get the waitlist link (032); Notifications holds the reminder email switch and
 * this device's push (037, D297); Language holds the person's reader language (D594); Appearance
 * holds this device's theme (D383); Privacy holds the analytics switch (035, D266).
 * `/me` never blocks the screen.
 */
export function SettingsScreen(): ReactElement {
  const copy = SETTINGS_COPY[useFrameLanguage()];
  const me = useQuery(meQuery());
  const config = useQuery(configQuery());
  const tokens = useQuery(ingestTokensQuery());
  const decks = useQuery(decksQuery());

  if (config.isPending || tokens.isPending || decks.isPending) {
    return <LoadingState label={copy.loading} />;
  }
  const failed = [config, tokens, decks].find((q) => q.isError && !q.data);
  if (failed || !config.data || !tokens.data || !decks.data) {
    return (
      <ErrorState
        message={isNetworkError(failed?.error) ? copy.offline : copy.loadFailed}
        onRetry={() => {
          void config.refetch();
          void tokens.refetch();
          void decks.refetch();
        }}
      />
    );
  }

  const { ingest } = config.data;

  return (
    <>
      <SettingsSection title={copy.profileTitle}>
        <ButtonLink href="/settings/profile" icon="user" label={copy.editProfile} variant="ghost" />
      </SettingsSection>
      {me.data?.isPlatformAdmin && (
        <SettingsSection title={copy.platform.title}>
          <ButtonRow>
            <ButtonLink
              href="/admin/waitlist"
              icon="list"
              label={copy.platform.waitlist}
              variant="ghost"
            />
            <ButtonLink
              href="/admin/decks"
              icon="key"
              label={copy.platform.waitingDecks}
              variant="ghost"
            />
            <ButtonLink
              href="/admin/domains"
              icon="link"
              label={copy.platform.domains}
              variant="ghost"
            />
            <ButtonLink
              href="/admin/second-step"
              icon="refresh"
              label={copy.platform.secondStepReset}
              variant="ghost"
            />
          </ButtonRow>
        </SettingsSection>
      )}
      {!ingest.enabled && (
        <p className="settings-notice" role="status">
          {copy.ingestOff}
        </p>
      )}

      <SendInSection shortcutUrl={ingest.shortcutUrl} emailDomain={ingest.emailDomain} />
      <TokensSection
        tokens={tokens.data.data}
        decks={decks.data}
        emailDomain={ingest.emailDomain}
      />
      <LanguageSection />
      <AppearanceSection />
      <NotificationsSection pushKey={config.data.push?.publicKey ?? null} />
      <PrivacySection
        configured={Boolean(config.data.analytics)}
        consent={me.data?.analyticsConsent}
      />
    </>
  );
}
