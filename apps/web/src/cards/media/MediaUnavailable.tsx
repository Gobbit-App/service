import type { ReactElement } from 'react';
import { useFrameLanguage } from '../../i18n/reader-frame';
import { CARD_COPY } from '../card-copy';

/** FR-017: a media card whose file can't be shown (no media storage, a rejected or gone file). */
export function MediaUnavailable({ label }: { label?: string }): ReactElement {
  const copy = CARD_COPY[useFrameLanguage()];
  return <p className="card-muted media-unavailable">{label ?? copy.fileUnavailable}</p>;
}
