import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { isNetworkError } from '../api/network-state';
import { meQuery } from '../api/queries';
import { APP_COPY } from '../app/app-copy';
import { useSignOut } from '../app/use-sign-out';
import { useFrameLanguage } from '../i18n/reader-frame';
import { DataSection } from '../settings/DataSection';
import { PasswordSection } from '../settings/PasswordSection';
import { SecondStepSection } from '../settings/SecondStepSection';
import { SettingsSection } from '../settings/SettingsSection';
import { Button } from '../ui/buttons/Button';
import { ErrorState, LoadingState } from '../ui/StatusViews';
import { PROFILE_COPY } from './profile-copy';
import { ProfileForm } from './ProfileForm';

/** 046 (Story 1): Profile: everything about you (password, your data and sign-out too). Needs a connection to load and save. */
export function ProfilePage(): ReactElement {
  const me = useQuery(meQuery());
  const signOut = useSignOut();
  const language = useFrameLanguage();
  const copy = PROFILE_COPY[language];
  if (me.isPending) return <LoadingState label={copy.loading} />;
  if (!me.data) {
    return (
      <ErrorState
        message={isNetworkError(me.error) ? copy.offlineLoad : copy.loadFailed}
        onRetry={() => void me.refetch()}
      />
    );
  }
  return (
    <>
      <SettingsSection title={APP_COPY[language].profile}>
        <ProfileForm
          userId={me.data.user.id}
          email={me.data.user.email}
          profile={me.data.profile}
        />
      </SettingsSection>
      <PasswordSection email={me.data.user.email} />
      <SecondStepSection />
      <DataSection />
      <SettingsSection title={copy.account}>
        <Button
          icon="sign-out"
          label={copy.signOut}
          variant="ghost"
          onClick={signOut.signOut}
          disabled={signOut.signingOut}
        />
      </SettingsSection>
    </>
  );
}
