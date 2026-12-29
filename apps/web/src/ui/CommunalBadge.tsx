import type { Language } from '@gobbit/shared/i18n';
import type { ReactElement } from 'react';
import { Icon } from './icons/Icon';
import { UI_COPY } from './ui-copy';

/** Marks a communal deck wherever its title or settings show. */
export function CommunalBadge({ language = 'en' }: { language?: Language }): ReactElement {
  return (
    <span className="communal-badge">
      <Icon name="community" />
      {UI_COPY[language].communal}
    </span>
  );
}
