import type { ReactElement } from 'react';
import type { Language } from '@gobbit/shared/i18n';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { BROWSE_COPY } from './browse-copy';
import { ALL_CATEGORIES } from './browse-params';
import type { CycleEntry } from './category-cycle';

/** The end page's marker on the track (never an item id: the observer reports it as is). */
export const END_PAGE_ID = 'browse:end';
export const END_TITLE_ID = 'browse-end-title';

/** "That's all in Food"; for All, "You've seen every card". */
export function endTitle(current: CycleEntry, language: Language = 'en'): string {
  const copy = BROWSE_COPY[language];
  return current.slug === ALL_CATEGORIES ? copy.endAll : copy.endIn(current.name);
}

/**
 * D248: one page after the last card. It is not an item: the address and the return entry
 * keep the last card. Offers the next category (if any) and the way back to the list.
 */
export function EndPage({
  current,
  nextCategory,
  onCategory,
  onClose,
  active,
}: {
  current: CycleEntry;
  nextCategory: CycleEntry | null;
  onCategory: (slug: string) => void;
  onClose: () => void;
  /** In the a11y tree only while it is the visible page. */
  active: boolean;
}): ReactElement {
  const frame = useFrameLanguage();
  const copy = BROWSE_COPY[frame];
  return (
    <section
      className="browse-page browse-page--end"
      data-item-id={END_PAGE_ID}
      aria-labelledby={END_TITLE_ID}
      aria-hidden={active ? undefined : true}
      inert={!active}
    >
      <div className="browse-end">
        <h2 className="browse-end__title" id={END_TITLE_ID} dir="auto">
          {endTitle(current, frame)}
        </h2>
        <ButtonRow>
          {nextCategory && (
            <Button
              icon="forward"
              label={copy.continueTo(nextCategory.name)}
              onClick={() => onCategory(nextCategory.slug)}
            />
          )}
          <Button icon="list" label={copy.backToList} variant="ghost" onClick={onClose} />
        </ButtonRow>
      </div>
    </section>
  );
}
