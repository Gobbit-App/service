import { useMemo, type ReactElement, type ReactNode } from 'react';
import type { Category, Item } from '@gobbit/shared';
import { checkMonthText } from '@gobbit/shared/last-checked';
import { cardAge } from '../lib/card-age';
import { useFrameLanguage } from '../i18n/reader-frame';
import { chipHref } from '../ui/chip-order';
import { NavLink } from '../ui/NavLink';
import { CardBar, ReaderActions } from './CardBar';
import { CoverBar } from './CoverBar';
import { CardBody } from './CardBody';
import { CardClamp } from './CardClamp';
import { CardReactions } from './CardReactions';
import { CreatorAvatar } from './CreatorAvatar';
import { CardSourceLink } from './CardSourceLink';
import type { ImageLoading } from './ImageCard';
import { Highlighted } from '../search/Highlighted';
import { CARD_COPY } from './card-copy';
import { useCloudName } from './use-cloud-name';

/** Category chips in item order; ids the reader can't see are absent from the map (D38). */
export function itemCategories(item: Item, categories: readonly Category[]): Category[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return item.categoryIds.flatMap((id) => byId.get(id) ?? []);
}

/**
 * The card frame (§4): title, body, category chips, added/edited age, then the action bar
 * (D213: every action lives inside the card; default Favorite + Share).
 */
export function Card({
  item,
  deckSlug,
  categories,
  linkTitle = true,
  highlight = '',
  now = new Date(),
  preview = false,
  image,
  coverLoading,
  actions,
  meta = true,
  source = true,
  titleId = `card-title-${item.id}`,
  clamp = false,
}: {
  item: Item;
  deckSlug: string;
  categories: readonly Category[];
  /** In a list the title opens `/i/:itemId`; on that page it is plain text. */
  linkTitle?: boolean;
  /** Search query whose words are marked in the title (D79). */
  highlight?: string;
  now?: Date;
  /** D136: the editor's preview: no favorite/share, title and chips as plain text. */
  preview?: boolean;
  /** D144: image loading hints (Browse: measured width, priority for the current card). */
  image?: ImageLoading;
  /** D411: Browse loads the current card's cover eagerly. */
  coverLoading?: 'lazy' | 'eager';
  /**
   * The card's action bar (e.g. CardActionBar); defaults to Favorite + Share. `false` renders
   * no bar (Browse puts the actions in its dock, D249).
   */
  actions?: ReactNode;
  /** D327: `false` hides the chips and age row (Browse shows content only); the creator avatar stays (D421). */
  meta?: boolean;
  /** `false` hides the source link button (the full view lists the source in its own section). */
  source?: boolean;
  /** The heading id; a second copy of a card on screen (the full view) needs its own. */
  titleId?: string;
  /** Lists cap the cover + body at a share of the screen, with a per-card Show more. */
  clamp?: boolean;
}): ReactElement {
  const cloudName = useCloudName();
  const frame = useFrameLanguage();
  const copy = CARD_COPY[frame];
  const chips = useMemo(() => itemCategories(item, categories), [item, categories]);
  const age = cardAge(item, now);
  const content = (
    <>
      <CoverBar cover={item.cover} cloudName={cloudName} loading={coverLoading} />
      <CardBody
        item={item}
        cloudName={cloudName}
        image={image}
        deckSlug={deckSlug}
        preview={preview}
        list={clamp}
      />
    </>
  );

  return (
    <article className="card" aria-labelledby={titleId}>
      <header className="card__header">
        <h2 className="card__title" id={titleId} dir="auto">
          {linkTitle && !preview ? (
            <NavLink href={`/i/${item.id}`}>
              <Highlighted text={item.title} query={highlight} />
            </NavLink>
          ) : (
            <Highlighted text={item.title} query={highlight} />
          )}
        </h2>
      </header>
      {clamp ? <CardClamp title={item.title}>{content}</CardClamp> : content}
      {source && <CardSourceLink item={item} />}
      {meta && item.lastCheckedAt && (
        <p className="card__checked">
          {copy.lastChecked(checkMonthText(item.lastCheckedAt, frame))}
        </p>
      )}
      {(meta ? chips.length > 0 || age || item.creator : item.creator) && (
        <footer className="card__meta">
          {meta && chips.length > 0 && (
            <ul className="card__chips" aria-label={copy.categories}>
              {chips.map((c) => (
                <li key={c.id}>
                  {preview ? (
                    <span className="chip chip--small">{c.name}</span>
                  ) : (
                    <NavLink
                      className="chip chip--small"
                      href={chipHref(deckSlug, { kind: 'category', slug: c.slug })}
                    >
                      {c.name}
                    </NavLink>
                  )}
                </li>
              ))}
            </ul>
          )}
          {/* One unit, so the avatar never wraps away from the age. */}
          <span className="card__byline">
            {meta && age && (
              <time
                className="card__age"
                dateTime={age.at.toISOString()}
                title={age.at.toLocaleString()}
              >
                {age.kind === 'added' ? copy.added(age.relative) : copy.edited(age.relative)}
              </time>
            )}
            <CreatorAvatar creator={item.creator} />
          </span>
        </footer>
      )}
      {!preview && <CardReactions item={item} />}
      {!preview &&
        (actions ?? (
          <CardBar>
            <ReaderActions item={item} />
          </CardBar>
        ))}
    </article>
  );
}
