import type { ReactElement } from 'react';
import { frameOf } from '@gobbit/shared/i18n';
import { POWERED_BY_COPY } from './powered-by-copy';
import { getDeckHost } from './host';

/** D610: the deck host's white-label footer, a link to the main site. Nothing on the main domain. */
export function PoweredBy(): ReactElement | null {
  const host = getDeckHost();
  if (!host) return null;
  const frame = frameOf(host.language);
  return (
    <footer className="powered-by" lang={frame.lang} dir={frame.dir}>
      <a href={host.mainUrl}>{POWERED_BY_COPY[host.language].poweredBy}</a>
    </footer>
  );
}
