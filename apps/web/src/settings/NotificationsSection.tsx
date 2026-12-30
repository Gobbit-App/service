import { useQuery } from '@tanstack/react-query';
import type { Language } from '@gobbit/shared/i18n';
import { useId, type ReactElement } from 'react';
import { notificationPreferencesQuery, useSetNotificationPreferences } from '../api/notifications';
import { useOnline } from '../api/offline';
import { useFrameLanguage } from '../i18n/reader-frame';
import { usePush, type PushNotice, type PushState } from '../push/use-push';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { SettingsSection } from './SettingsSection';
import { SETTINGS_COPY } from './settings-copy';

export const NOTIFICATION_COPY = SETTINGS_COPY.en.notifications;

export function noticeText(notice: PushNotice, language: Language = 'en'): string {
  const copy = SETTINGS_COPY[language].notifications;
  return typeof notice === 'object' ? copy.sent(notice.tested) : copy.notice[notice];
}

/**
 * 037 (D297, contracts/web-ui.md): Settings → Notifications. The email switch always; the push
 * block only when the server has VAPID keys (`config.push`).
 */
export function NotificationsSection({ pushKey }: { pushKey: string | null }): ReactElement {
  const copy = SETTINGS_COPY[useFrameLanguage()].notifications;
  return (
    <SettingsSection title={copy.title}>
      <EmailSwitch />
      {pushKey && <PushControls publicKey={pushKey} />}
    </SettingsSection>
  );
}

function EmailSwitch(): ReactElement {
  const copy = SETTINGS_COPY[useFrameLanguage()].notifications;
  const online = useOnline();
  const prefs = useQuery(notificationPreferencesQuery());
  const save = useSetNotificationPreferences();
  const statusId = useId();
  return (
    <>
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={prefs.data?.reminderEmails ?? false}
          disabled={!online || !prefs.data || save.isPending}
          aria-describedby={statusId}
          onChange={(event) => save.mutate({ reminderEmails: event.target.checked })}
        />
        <span>{copy.emailSwitch}</span>
      </label>
      <p id={statusId} className="muted">
        {online ? '' : copy.emailOffline}
      </p>
      {save.isError && (
        <p className="form-error" role="alert">
          {copy.emailFailed}
        </p>
      )}
    </>
  );
}

function PushControls({ publicKey }: { publicKey: string }): ReactElement {
  return <PushBlock push={usePush(publicKey)} />;
}

/** Rendering only, so tests drive it with a plain `PushState`. */
export function PushBlock({ push }: { push: PushState }): ReactElement {
  const language = useFrameLanguage();
  const copy = SETTINGS_COPY[language].notifications;
  const online = useOnline();
  const offline = online ? null : copy.emailOffline;
  if (push.support !== 'ready') {
    return <p className="settings-notice">{copy.support[push.support]}</p>;
  }
  return (
    <>
      <p className="settings-notice">{push.subscribed ? copy.on : copy.pushIntro}</p>
      <ButtonRow>
        {push.subscribed ? (
          <>
            <Button
              icon="send"
              label={copy.test}
              variant="ghost"
              disabled={push.busy}
              disabledReason={offline}
              onClick={push.test}
            />
            <Button
              icon="bell-off"
              label={copy.disable}
              variant="ghost"
              disabled={push.busy}
              disabledReason={offline}
              onClick={push.disable}
            />
          </>
        ) : (
          <Button
            icon="bell"
            label={copy.enable}
            disabled={push.busy || push.subscribed === null}
            disabledReason={offline}
            onClick={push.enable}
          />
        )}
      </ButtonRow>
      {push.notice && (
        <p className={push.notice === 'failed' ? 'form-error' : 'muted'} role="status">
          {noticeText(push.notice, language)}
        </p>
      )}
    </>
  );
}
