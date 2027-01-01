import { createFileRoute } from '@tanstack/react-router';
import { AppHeader } from '../app/AppHeader';
import { BottomBar } from '../app/BottomBar';
import { useFrameLanguage } from '../i18n/reader-frame';
import { SECOND_STEP_COPY } from '../settings/second-step-copy';
import { SecondStepPage } from '../settings/SecondStepPage';

/** 072: `/settings/second-step`; lazy via autoCodeSplitting, laid out like Profile. */
export const Route = createFileRoute('/settings_/second-step')({
  component: SecondStep,
});

function SecondStep() {
  const copy = SECOND_STEP_COPY[useFrameLanguage()];
  return (
    <>
      <AppHeader title={copy.title} back="/settings/profile" />
      <main className="page">
        <SecondStepPage />
      </main>
      <BottomBar />
    </>
  );
}
