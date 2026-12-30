import { Fragment } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { Category, Item } from '@gobbit/shared';
import { itemCategories } from '../../cards/Card';
import { EntityChips } from '../../cards/EntityChips';
import { useFrameLanguage } from '../../i18n/reader-frame';
import { BROWSE_COPY } from '../browse-copy';
import { itemTypeLabel } from '../source-kind';
import { SectionFrame } from './SectionFrame';

export const NO_DETAILS_COPY = BROWSE_COPY.en.noDetails;

function hasEntities(entities: Item['entities']): boolean {
  return Object.values(entities).some((values) => (values?.length ?? 0) > 0);
}

function CategoryNames({
  names,
  onCategory,
}: {
  names: readonly Category[];
  onCategory?: (slug: string) => void;
}): ReactNode {
  const copy = BROWSE_COPY[useFrameLanguage()];
  if (names.length === 0) return <>{copy.none}</>;
  if (!onCategory) {
    return names.map((category, index) => (
      <Fragment key={category.id}>
        {index > 0 && ', '}
        <bdi>{category.name}</bdi>
      </Fragment>
    ));
  }
  return (
    <span className="browse-section__categories">
      {names.map((category) => (
        <button
          key={category.id}
          type="button"
          className="chip chip--small"
          aria-label={copy.browseCategory(category.name)}
          onClick={() => onCategory(category.slug)}
        >
          <bdi>{category.name}</bdi>
        </button>
      ))}
    </span>
  );
}

/**
 * D246: the extracted details, the categories and the card type, under the card. In the full
 * view each category is a button that browses it (D336).
 */
export function CardDetails({
  item,
  categories,
  onCategory,
}: {
  item: Item;
  categories: readonly Category[];
  onCategory?: (slug: string) => void;
}): ReactElement {
  const frame = useFrameLanguage();
  const copy = BROWSE_COPY[frame];
  const names = itemCategories(item, categories);
  return (
    <SectionFrame id={`browse-details-${item.id}`} title={copy.detailsTitle}>
      {hasEntities(item.entities) ? (
        <EntityChips entities={item.entities} />
      ) : (
        <p className="card-muted">{copy.noDetails}</p>
      )}
      <dl className="browse-section__facts">
        <dt>{copy.categories}</dt>
        <dd>
          <CategoryNames names={names} onCategory={onCategory} />
        </dd>
        <dt>{copy.type}</dt>
        <dd>{itemTypeLabel(item.type, frame)}</dd>
      </dl>
    </SectionFrame>
  );
}
