import { useMutation } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useOnline } from '../api/offline';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { downloadExport, exportErrorMessage } from './export';
import { SettingsSection } from './SettingsSection';
import { SETTINGS_COPY } from './settings-copy';

/** 060: export and account deletion, on the profile page. */
export function DataSection(): ReactElement {
  const language = useFrameLanguage();
  const copy = SETTINGS_COPY[language].data;
  const online = useOnline();
  const download = useMutation({ mutationFn: () => downloadExport() });
  return (
    <SettingsSection title={copy.title}>
      <p className="settings-notice">{copy.intro}</p>
      <ButtonRow>
        <Button
          icon="file"
          label={copy.download}
          variant="ghost"
          disabled={download.isPending}
          disabledReason={online ? null : copy.offline}
          onClick={() => download.mutate()}
        />
        <ButtonLink
          href="/settings/delete"
          icon="trash"
          label={copy.deleteAccount}
          variant="ghost"
        />
      </ButtonRow>
      {download.isError && (
        <p className="form-error" role="alert">
          {exportErrorMessage(download.error, language)}
        </p>
      )}
    </SettingsSection>
  );
}
