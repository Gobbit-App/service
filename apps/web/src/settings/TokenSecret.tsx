import type { ReactElement } from 'react';
import type { IngestTokenCreated } from '@gobbit/shared';
import { useFrameLanguage } from '../i18n/reader-frame';
import { CopyButton } from './CopyButton';
import { ingestEmailAddress } from './ingest-token-view';
import { SETTINGS_COPY } from './settings-copy';
import { Button } from '../ui/buttons/Button';

/** D99: the only time the plain token is visible; the email-in address derives from it (D104). */
export function TokenSecret({
  created,
  emailDomain,
  onDone,
}: {
  created: IngestTokenCreated;
  emailDomain: string | null;
  onDone: () => void;
}): ReactElement {
  const copy = SETTINGS_COPY[useFrameLanguage()].secret;
  const [before, after] = copy.copyNow.split('{name}');
  const email = ingestEmailAddress(created.token, emailDomain);
  return (
    <div className="token-secret" role="status">
      <p>
        <strong>
          {before}
          <bdi>{created.label}</bdi>
          {after}
        </strong>{' '}
        {copy.once}
      </p>
      <div className="token-secret__row">
        <code className="token-secret__value" dir="ltr">
          {created.token}
        </code>
        <CopyButton value={created.token} label={copy.copyToken} />
      </div>
      {email && (
        <>
          <p>{copy.forward}</p>
          <div className="token-secret__row">
            <code className="token-secret__value" dir="ltr">
              {email}
            </code>
            <CopyButton value={email} label={copy.copyEmail} />
          </div>
        </>
      )}
      <Button icon="check" label={copy.done} onClick={onDone} />
    </div>
  );
}
