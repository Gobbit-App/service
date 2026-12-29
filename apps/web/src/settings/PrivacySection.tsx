import { useId, type ReactElement } from 'react';
import type { AnalyticsConsent } from '@gobbit/shared';
import { ANALYTICS_SETTINGS_COPY } from '@gobbit/shared/analytics';
import type { Language } from '@gobbit/shared/i18n';
import { useSetAnalyticsConsent } from '../api/analytics-consent';
import { useOnline } from '../api/offline';
import { useFrameLanguage } from '../i18n/reader-frame';
import { SettingsSection } from './SettingsSection';
import { SETTINGS_COPY } from './settings-copy';

/** D266: "Since {date}" for an answer, "Not answered yet (off)" otherwise (D281). */
export function consentStatus(
  consent: AnalyticsConsent | undefined,
  language: Language = 'en',
): string {
  const copy = ANALYTICS_SETTINGS_COPY[language];
  if (!consent?.at || consent.value === 'unanswered') return copy.unanswered;
  const date = new Date(consent.at);
  const label = Number.isNaN(date.getTime()) ? consent.at : date.toLocaleDateString();
  return copy.since.replace('{date}', label);
}

/**
 * D266: Settings → Privacy. With analytics off on this server, one line and nothing else
 * (FR-013); otherwise what is measured and a switch (off until allowed, D281). Offline the switch is
 * disabled — nothing is queued.
 */
export function PrivacySection({
  configured,
  consent,
}: {
  configured: boolean;
  consent: AnalyticsConsent | undefined;
}): ReactElement {
  const language = useFrameLanguage();
  const copy = ANALYTICS_SETTINGS_COPY[language];
  const title = SETTINGS_COPY[language].privacyTitle;
  const online = useOnline();
  const save = useSetAnalyticsConsent();
  const statusId = useId();

  if (!configured) {
    return (
      <SettingsSection title={title}>
        <p className="settings-notice">{copy.unconfigured}</p>
      </SettingsSection>
    );
  }

  const on = consent?.value === 'allowed';
  const disabled = !online || save.isPending || !consent;

  return (
    <SettingsSection title={title}>
      <p className="settings-notice">{copy.text}</p>
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={on}
          disabled={disabled}
          aria-describedby={statusId}
          onChange={(event) =>
            save.mutate({
              value: event.target.checked ? 'allowed' : 'declined',
              source: 'settings',
            })
          }
        />
        <span>{copy.switchLabel}</span>
      </label>
      <p id={statusId} className="muted">
        {online ? consentStatus(consent, language) : copy.offline}
      </p>
      {save.isError && (
        <p className="form-error" role="alert">
          {copy.failed}
        </p>
      )}
    </SettingsSection>
  );
}
