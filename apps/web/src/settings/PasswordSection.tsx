import { useMutation } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { isApiError } from '../api/api-error';
import { api, unwrap } from '../api/client';
import { useOnline } from '../api/offline';
import { getDeckHost } from '../app/host';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { SIGN_IN_COPY } from '../ui/sign-in-copy';
import { PASSWORD_COPY } from './password-copy';
import { SettingsSection } from './SettingsSection';

/**
 * D656: one button that mails a password link to the member's own address. It never says
 * whether a password exists. Main address only.
 */
export function PasswordSection({ email }: { email: string | undefined }): ReactElement | null {
  const online = useOnline();
  const language = useFrameLanguage();
  const copy = PASSWORD_COPY[language];
  const signIn = SIGN_IN_COPY[language];
  const send = useMutation({
    mutationFn: (to: string) =>
      unwrap(
        api.POST('/auth/magic-link', {
          body: { email: to, setPassword: true, next: '/settings/profile' },
        }),
      ),
  });
  if (!email || getDeckHost()) return null;
  const [before = '', after = ''] = copy.sent.split('{email}');

  return (
    <SettingsSection title={signIn.password}>
      {send.isSuccess ? (
        <p className="settings-notice" role="status">
          {before}
          <bdi>{email}</bdi>
          {after}
        </p>
      ) : (
        <>
          <p className="settings-notice">{copy.intro}</p>
          <ButtonRow>
            <Button
              className="settings-password"
              icon="key"
              label={signIn.sendPassword}
              variant="ghost"
              disabled={send.isPending}
              disabledReason={online ? null : copy.offline}
              onClick={() => send.mutate(email)}
            />
          </ButtonRow>
          {send.isError && (
            <p className="form-error" role="alert">
              {isApiError(send.error) && send.error.status === 429 ? signIn.tooMany : signIn.failed}
            </p>
          )}
        </>
      )}
    </SettingsSection>
  );
}
