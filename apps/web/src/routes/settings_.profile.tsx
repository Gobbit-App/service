import { createFileRoute } from '@tanstack/react-router';
import { APP_COPY } from '../app/app-copy';
import { AppHeader } from '../app/AppHeader';
import { BottomBar } from '../app/BottomBar';
import { useFrameLanguage } from '../i18n/reader-frame';
import { ProfilePage } from '../profile/ProfilePage';

/** 046: the member's profile (`/settings/profile`); lazy via autoCodeSplitting. `settings_` keeps it out of the Settings layout (which has no Outlet). */
export const Route = createFileRoute('/settings_/profile')({
  component: Profile,
});

function Profile() {
  const copy = APP_COPY[useFrameLanguage()];
  return (
    <>
      <AppHeader title={copy.profile} back="/settings" />
      <main className="page">
        <ProfilePage />
      </main>
      <BottomBar />
    </>
  );
}
