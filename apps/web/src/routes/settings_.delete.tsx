import { createFileRoute } from '@tanstack/react-router';
import { AppHeader } from '../app/AppHeader';
import { BottomBar } from '../app/BottomBar';
import { DeleteAccountPage } from '../settings/DeleteAccountPage';

/** 060: delete my account (`/settings/delete`); `settings_` keeps it out of the Settings layout, like Profile. */
export const Route = createFileRoute('/settings_/delete')({
  component: Delete,
});

function Delete() {
  return (
    <>
      <AppHeader title="Delete account" back="/settings/profile" />
      <main className="page">
        <DeleteAccountPage />
      </main>
      <BottomBar />
    </>
  );
}
