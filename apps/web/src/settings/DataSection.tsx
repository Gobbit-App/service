import { useMutation } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useOnline } from '../api/offline';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { downloadExport, EXPORT_LABEL, exportErrorMessage } from './export';
import { SettingsSection } from './SettingsSection';

/** 060: export and account deletion, on the profile page. */
export function DataSection(): ReactElement {
  const online = useOnline();
  const download = useMutation({ mutationFn: () => downloadExport() });
  return (
    <SettingsSection title="Your data">
      <p className="settings-notice">Download everything you have in Gobbit as one file.</p>
      <div className="settings-actions">
        <Button
          icon="file"
          label={EXPORT_LABEL}
          variant="ghost"
          disabled={download.isPending}
          disabledReason={online ? null : 'You’re offline'}
          onClick={() => download.mutate()}
        />
        <ButtonLink
          href="/settings/delete"
          icon="trash"
          label="Delete my account"
          variant="ghost"
        />
      </div>
      {download.isError && (
        <p className="form-error" role="alert">
          {exportErrorMessage(download.error)}
        </p>
      )}
    </SettingsSection>
  );
}
