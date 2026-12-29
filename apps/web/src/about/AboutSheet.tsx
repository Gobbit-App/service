import { stagingSuffix } from '@gobbit/shared/environment';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, type ReactElement } from 'react';
import { configQuery } from '../api/queries';
import { HEADER_LOGO_SRC } from '../app/AppHeader';
import { mainUrl } from '../app/host';
import { usePendingUpdate } from '../app/sw-update-store';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { Sheet } from '../ui/sheet/Sheet';
import { ABOUT_COPY } from './about-copy';
import {
  copyrightLine,
  ISSUES_URL,
  LICENSE_URL,
  NOTICES_PATH,
  PRIVACY_PATH,
  releasedLabel,
  SECURITY_URL,
  serverVersion,
  serviceCredits,
  SOURCE_URL,
  versionLabel,
  type VersionLabel,
} from './about-info';
import './about.css';

export interface BuildInfo {
  commit: string;
  builtAt: string;
}

const BUILD: BuildInfo = { commit: __APP_COMMIT__, builtAt: __APP_BUILT_AT__ };

function Version({ version }: { version: VersionLabel }): ReactElement {
  if (!version.href) return <>{version.label}</>;
  return (
    <a href={version.href} target="_blank" rel="noopener noreferrer">
      <code>{version.label}</code>
    </a>
  );
}

/**
 * D354: About Gobbit, from the bottom bar's ⋯ menu, in the shared sheet (D304): logo, version
 * (commit) and release date of this build, the server's commit when it differs, the outside
 * services this server uses (from `/config`), the license, the bundled packages' notices and
 * where to report problems; offers the reload while a new version waits. Works offline from the build and the persisted config.
 */
export function AboutSheet({
  onClose,
  build = BUILD,
}: {
  onClose: () => void;
  build?: BuildInfo;
}): ReactElement {
  const language = useFrameLanguage();
  const copy = ABOUT_COPY[language];
  const config = useQuery(configQuery());
  const applyUpdate = usePendingUpdate();
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const servicesId = useId();
  const sourceId = useId();

  const released = releasedLabel(build.builtAt);
  const server = serverVersion(build.commit, config.data?.commit, language);
  const credits = config.data ? serviceCredits(config.data, language) : [];

  return (
    <Sheet labelledBy={titleId} onClose={onClose} initialFocus={closeRef} className="about">
      <div className="about__brand">
        <img className="about__logo" src={HEADER_LOGO_SRC} alt="" width="56" height="56" />
        <div>
          <h2 id={titleId} className="sheet__title about__title">
            Gobbit{stagingSuffix(window.location.hostname)}
          </h2>
          <p className="about__tagline">{copy.tagline}</p>
        </div>
      </div>

      <dl className="about__facts">
        <dt>{copy.version}</dt>
        <dd>
          <Version version={versionLabel(build.commit, language)} />
        </dd>
        {released && (
          <>
            <dt>{copy.released}</dt>
            <dd>
              <time dateTime={build.builtAt}>{released}</time>
            </dd>
          </>
        )}
        {server && (
          <>
            <dt>{copy.server}</dt>
            <dd>
              <Version version={server} />
            </dd>
          </>
        )}
      </dl>

      {applyUpdate && (
        <div className="about__update" role="status">
          <p>{copy.updateReady}</p>
          <Button icon="refresh" label={copy.reload} onClick={applyUpdate} />
        </div>
      )}

      {credits.length > 0 && (
        <section className="about__section" aria-labelledby={servicesId}>
          <h3 id={servicesId}>{copy.services}</h3>
          <ul className="about__credits">
            {credits.map((credit) => (
              <li key={credit.key}>
                {credit.href ? (
                  <a href={credit.href} target="_blank" rel="noopener noreferrer">
                    {credit.name}
                  </a>
                ) : (
                  <strong>{credit.name}</strong>
                )}{' '}
                {credit.purpose}.
              </li>
            ))}
          </ul>
          <p className="about__fine">{copy.trademarks}</p>
        </section>
      )}

      <section className="about__section" aria-labelledby={sourceId}>
        <h3 id={sourceId}>{copy.openSource}</h3>
        <p className="about__text">
          {copy.licenseBefore}
          <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
            <bdi>Mozilla Public License 2.0</bdi>
          </a>
          {copy.licenseAfter}
        </p>
        <ul className="about__credits">
          <li>
            <a href={mainUrl(PRIVACY_PATH)} target="_blank" rel="noopener noreferrer">
              {copy.privacyNotice}
            </a>
          </li>
          <li>
            <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
              {copy.sourceCode}
            </a>
          </li>
          <li>
            <a href={NOTICES_PATH} target="_blank" rel="noopener noreferrer">
              {copy.notices}
            </a>
          </li>
          <li>
            <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
              {copy.report}
            </a>
          </li>
          <li>
            <a href={SECURITY_URL} target="_blank" rel="noopener noreferrer">
              {copy.securityPolicy}
            </a>
          </li>
        </ul>
      </section>

      <p className="about__fine">
        <bdi>{copyrightLine(build.builtAt)}</bdi>
      </p>

      <ButtonRow className="sheet__actions">
        <Button ref={closeRef} icon="close" label={copy.close} onClick={onClose} />
      </ButtonRow>
    </Sheet>
  );
}
