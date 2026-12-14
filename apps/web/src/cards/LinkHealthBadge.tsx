import type { ReactElement } from 'react';
import type { LinkHealth } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { useFrameLanguage } from '../i18n/reader-frame';
import { CARD_COPY } from './card-copy';

const HEALTH_KEY = { dead: 'linkDead', changed: 'linkChanged' } as const;

export const LINK_HEALTH_COPY: Record<LinkHealth['status'], string> = {
  dead: CARD_COPY.en.linkDead,
  changed: CARD_COPY.en.linkChanged,
};

/** Formats the check time for the badge's tooltip; invalid dates fall back to the raw value. */
export function checkedTitle(checkedAt: string, language: Language = 'en'): string {
  const { checked } = CARD_COPY[language];
  const date = new Date(checkedAt);
  if (Number.isNaN(date.getTime())) return checked(checkedAt);
  return checked(date.toLocaleDateString(undefined, { dateStyle: 'medium' }));
}

/** D165: a quiet note on a flagged link card, shown to every reader. */
export function LinkHealthBadge({ health }: { health: LinkHealth }): ReactElement {
  const frame = useFrameLanguage();
  return (
    <p
      className="link-health"
      data-status={health.status}
      title={checkedTitle(health.checkedAt, frame)}
    >
      {CARD_COPY[frame][HEALTH_KEY[health.status]]}
    </p>
  );
}
