import type { ReactElement } from 'react';
import type { Deck } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { SettingsSection } from '../settings/SettingsSection';

const EN = {
  title: 'Domain',
  intro: 'This deck has its own web address.',
  status: { pending: 'Being set up', active: 'Live', failed: 'Not working' },
};

const HE: typeof EN = {
  title: 'דומיין',
  intro: 'לדק הזה יש כתובת אינטרנט משלו.',
  status: { pending: 'בהקמה', active: 'פעיל', failed: 'לא עובד' },
};

const COPY: Record<Language, typeof EN> = { en: EN, he: HE };

/** Read-only: an admin assigns the domain, owners only see it. */
export function DomainSection({ deck }: { deck: Deck }): ReactElement | null {
  if (!deck.domain || deck.role !== 'owner') return null;
  const copy = COPY[deck.language];
  return (
    <SettingsSection title={copy.title}>
      <div className="card-editor admin-form" dir={deck.language === 'he' ? 'rtl' : undefined}>
        <p className="muted">{copy.intro}</p>
        <p>
          <bdi>{deck.domain.hostname}</bdi>
        </p>
        <p className="muted">{copy.status[deck.domain.status]}</p>
      </div>
    </SettingsSection>
  );
}
