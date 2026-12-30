import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type ReactElement } from 'react';
import type { Deck } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { SettingsSection } from '../settings/SettingsSection';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { Sheet } from '../ui/sheet/Sheet';
import { AdminError } from './AdminError';
import { membersQuery, useHandOver } from './deck-admin-queries';

const EN = {
  title: 'Ownership',
  intro: 'You are the owner of this deck. You can hand it over to one of its members.',
  select: 'New owner',
  choose: 'Choose a member',
  action: 'Hand over this deck',
  sheetTitle: 'Hand over this deck?',
  warning:
    'Ownership passes to {name}, including the right to delete the deck. Only {name} can hand it back. You stay as a co-owner.',
  keep: 'Keep ownership',
  confirm: 'Hand over',
};

const HE: typeof EN = {
  title: 'בעלות',
  intro: 'אתם הבעלים של הדק הזה. אפשר להעביר אותו לאחד מחברי הדק.',
  select: 'בעלים חדשים',
  choose: 'בחרו חבר',
  action: 'העברת הדק',
  sheetTitle: 'להעביר את הדק?',
  warning:
    'הבעלות עוברת אל {name}, כולל הזכות למחוק את הדק. רק {name} יכולים להחזיר אותה. אתם נשארים בעלים שותפים.',
  keep: 'להישאר הבעלים',
  confirm: 'העברה',
};

const COPY: Record<Language, typeof EN> = { en: EN, he: HE };

/** Account owner of a shared or communal deck only: a co-owner has no implicit row of their own. */
export function OwnershipSection({
  deck,
  meId,
  online,
}: {
  deck: Deck;
  meId: string | undefined;
  online: boolean;
}): ReactElement | null {
  const members = useQuery(membersQuery(deck.slug));
  const handOver = useHandOver(deck);
  const [target, setTarget] = useState('');
  const [asking, setAsking] = useState(false);
  const selectId = useId();
  const titleId = useId();
  const descriptionId = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  const copy = COPY[deck.language];

  const isAccountOwner =
    !!meId && members.data?.some((m) => m.implicit && m.userId === meId) === true;
  if (deck.kind === 'personal' || !isAccountOwner) return null;

  const candidates = members.data!.filter(
    (m) => m.userId && m.acceptedAt && !m.implicit && m.userId !== meId,
  );
  const chosen = candidates.find((m) => m.userId === target);

  return (
    <SettingsSection title={copy.title}>
      <div className="card-editor admin-form" dir={deck.language === 'he' ? 'rtl' : undefined}>
        <p className="muted">{copy.intro}</p>
        <label htmlFor={selectId}>{copy.select}</label>
        <select
          id={selectId}
          value={target}
          disabled={!online || handOver.isPending}
          onChange={(event) => setTarget(event.currentTarget.value)}
        >
          <option value="">{copy.choose}</option>
          {candidates.map((m) => (
            <option key={m.userId} value={m.userId as string}>
              {m.displayName}
            </option>
          ))}
        </select>
        <Button
          icon="user"
          label={copy.action}
          variant="danger"
          disabled={!online || !chosen || handOver.isPending}
          onClick={() => setAsking(true)}
        />
        <AdminError error={handOver.error} />
      </div>
      {asking && chosen && (
        <Sheet
          labelledBy={titleId}
          describedBy={descriptionId}
          onClose={() => setAsking(false)}
          initialFocus={keepRef}
        >
          <h2
            id={titleId}
            className="sheet__title"
            dir={deck.language === 'he' ? 'rtl' : undefined}
          >
            {copy.sheetTitle}
          </h2>
          <p
            id={descriptionId}
            className="sheet__text"
            dir={deck.language === 'he' ? 'rtl' : undefined}
          >
            {copy.warning
              .split('{name}')
              .flatMap((part, i, all) =>
                i < all.length - 1 ? [part, <bdi key={i}>{chosen.displayName}</bdi>] : [part],
              )}
          </p>
          <ButtonRow className="sheet__actions">
            <Button ref={keepRef} icon="close" label={copy.keep} onClick={() => setAsking(false)} />
            <Button
              icon="user"
              label={copy.confirm}
              variant="danger"
              disabled={handOver.isPending}
              onClick={() =>
                handOver.mutate(chosen.userId as string, {
                  onSettled: () => setAsking(false),
                  onSuccess: () => setTarget(''),
                })
              }
            />
          </ButtonRow>
        </Sheet>
      )}
    </SettingsSection>
  );
}
