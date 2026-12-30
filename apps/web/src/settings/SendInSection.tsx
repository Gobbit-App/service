import { Fragment, type ReactElement, type ReactNode } from 'react';
import { useFrameLanguage } from '../i18n/reader-frame';
import { SettingsSection } from './SettingsSection';
import { SETTINGS_COPY } from './settings-copy';

function fill(template: string, parts: Record<string, ReactNode>): ReactNode[] {
  return template
    .split(/(\{\w+\})/)
    .map((piece, i) => <Fragment key={i}>{parts[piece.slice(1, -1)] ?? piece}</Fragment>);
}

/**
 * D99/D104: what tokens are for, and only the ways to use one that this server has set up
 * (Shortcut link, email-in); the plain HTTP endpoint always works.
 */
export function SendInSection({
  shortcutUrl,
  emailDomain,
  origin = globalThis.location?.origin ?? '',
}: {
  shortcutUrl: string | null;
  emailDomain: string | null;
  origin?: string;
}): ReactElement {
  const copy = SETTINGS_COPY[useFrameLanguage()].sendIn;
  return (
    <SettingsSection title={copy.title}>
      <p>{copy.intro}</p>
      <ul className="send-in-ways" aria-label={copy.ways}>
        {shortcutUrl && (
          <li>
            <strong>{copy.iphone}</strong>{' '}
            {fill(copy.shortcut, {
              link: (
                <a href={shortcutUrl} target="_blank" rel="noreferrer">
                  {copy.shortcutLink}
                </a>
              ),
            })}
          </li>
        )}
        {emailDomain && (
          <li>
            <strong>{copy.emailLabel}</strong>{' '}
            {fill(copy.email, {
              domain: (
                <strong>
                  <bdi>{emailDomain}</bdi>
                </strong>
              ),
            })}
          </li>
        )}
        <li>
          <strong>{copy.scripts}</strong>{' '}
          {fill(copy.send, {
            post: <code dir="ltr">{'POST'}</code>,
            url: <code dir="ltr">{`${origin}/api/ingest`}</code>,
            header: <code dir="ltr">{'Authorization: Bearer <token>'}</code>,
            urlField: <code dir="ltr">{'url'}</code>,
            textField: <code dir="ltr">{'text'}</code>,
            filesField: <code dir="ltr">{'files'}</code>,
          })}
        </li>
      </ul>
    </SettingsSection>
  );
}
