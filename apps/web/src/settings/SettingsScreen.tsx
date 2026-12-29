import { DOMAINS_LINK_LABEL } from '../admin/domains-copy';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useOnline } from '../api/offline';
import { ingestTokensQuery } from '../api/ingest-tokens';
import { isNetworkError } from '../api/network-state';
import { configQuery, decksQuery, meQuery } from '../api/queries';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { ErrorState, LoadingState } from '../ui/StatusViews';
import { AppearanceSection } from './AppearanceSection';
import { downloadExport, EXPORT_LABEL, exportErrorMessage } from './export';
import { NotificationsSection } from './NotificationsSection';
import { PasswordSection } from './PasswordSection';
import { PrivacySection } from './PrivacySection';
import { SendInSection } from './SendInSection';
import { SettingsSection } from './SettingsSection';
import { TokensSection } from './TokensSection';

function DataSection(): ReactElement {
  const online = useOnline();
  const download = useMutation({ mutationFn: () => downloadExport() });
  return (
    <SettingsSection title="Your data">
      <p className="settings-notice">Download everything you have in Gobbit as one file.</p>
      <ButtonRow>
        <Button
          icon="file"
          label={EXPORT_LABEL}
          variant="ghost"
          disabled={download.isPending}
          disabledReason={online ? null : 'You’re offline'}
          onClick={() => download.mutate()}
        />
        <ButtonLink
          href="/settings/delete"
          icon="trash"
          label="Delete my account"
          variant="ghost"
        />
      </ButtonRow>
      {download.isError && (
        <p className="form-error" role="alert">
          {exportErrorMessage(download.error)}
        </p>
      )}
    </SettingsSection>
  );
}

/**
 * D99/D104: what ingest tokens are for and how to use them, then the tokens themselves; platform
 * admins also get the waitlist link (032); Notifications holds the reminder email switch and
 * this device's push (037, D297); Appearance holds this device's theme (D383); Privacy holds
 * the analytics switch (035, D266).
 * `/me` never blocks the screen.
 */
export function SettingsScreen(): ReactElement {
  const me = useQuery(meQuery());
  const config = useQuery(configQuery());
  const tokens = useQuery(ingestTokensQuery());
  const decks = useQuery(decksQuery());

  if (config.isPending || tokens.isPending || decks.isPending) {
    return <LoadingState label="Loading settings…" />;
  }
  const failed = [config, tokens, decks].find((q) => q.isError && !q.data);
  if (failed || !config.data || !tokens.data || !decks.data) {
    return (
      <ErrorState
        message={
          isNetworkError(failed?.error)
            ? "You're offline. Settings need a connection."
            : "Couldn't load your settings."
        }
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
      <SettingsSection title="Profile">
        <ButtonLink
          href="/settings/profile"
          icon="user"
          label="Edit your profile"
          variant="ghost"
        />
      </SettingsSection>
      {me.data?.isPlatformAdmin && (
        <SettingsSection title="Platform">
          <ButtonRow>
            <ButtonLink href="/admin/waitlist" icon="list" label="Waitlist" variant="ghost" />
            <ButtonLink href="/admin/decks" icon="key" label="Waiting decks" variant="ghost" />
            <ButtonLink
              href="/admin/domains"
              icon="link"
              label={DOMAINS_LINK_LABEL}
              variant="ghost"
            />
          </ButtonRow>
        </SettingsSection>
      )}
      {!ingest.enabled && (
        <p className="settings-notice" role="status">
          Sharing into Gobbit is turned off on this server, so tokens won’t create cards yet.
        </p>
      )}

      <SendInSection shortcutUrl={ingest.shortcutUrl} emailDomain={ingest.emailDomain} />
      <TokensSection
        tokens={tokens.data.data}
        decks={decks.data}
        emailDomain={ingest.emailDomain}
      />
      <AppearanceSection />
      <NotificationsSection pushKey={config.data.push?.publicKey ?? null} />
      <PrivacySection
        configured={Boolean(config.data.analytics)}
        consent={me.data?.analyticsConsent}
      />
      <PasswordSection email={me.data?.user.email} />
      <DataSection />
    </>
  );
}
