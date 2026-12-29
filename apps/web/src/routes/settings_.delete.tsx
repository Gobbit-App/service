import { createFileRoute } from '@tanstack/react-router';
import { AppHeader } from '../app/AppHeader';
import { BottomBar } from '../app/BottomBar';
import { useFrameLanguage } from '../i18n/reader-frame';
import { DeleteAccountPage } from '../settings/DeleteAccountPage';
import { SETTINGS_COPY } from '../settings/settings-copy';

/** 060: delete my account (`/settings/delete`); `settings_` keeps it out of the Settings layout, like Profile. */
export const Route = createFileRoute('/settings_/delete')({
  component: Delete,
});

function Delete() {
  const copy = SETTINGS_COPY[useFrameLanguage()].deletion;
  return (
    <>
      <AppHeader title={copy.pageTitle} back="/settings/profile" />
      <main className="page">
        <DeleteAccountPage />
      </main>
      <BottomBar />
    </>
  );
}
