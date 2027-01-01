import type { ReactElement } from 'react';
import { getDeckHost } from '../app/host';
import { useFrameLanguage } from '../i18n/reader-frame';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { SECOND_STEP_COPY } from './second-step-copy';
import { SettingsSection } from './SettingsSection';

/** 072: the way from the profile page to the second step settings. Main address only. */
export function SecondStepSection(): ReactElement | null {
  const copy = SECOND_STEP_COPY[useFrameLanguage()];
  if (getDeckHost()) return null;
  return (
    <SettingsSection title={copy.title}>
      <p className="settings-notice">{copy.intro}</p>
      <ButtonRow>
        <ButtonLink
          className="settings-second-step"
          href="/settings/second-step"
          icon="settings"
          label={copy.title}
          variant="ghost"
        />
      </ButtonRow>
    </SettingsSection>
  );
}
