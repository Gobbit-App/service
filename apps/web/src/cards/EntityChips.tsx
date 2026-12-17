import type { ReactElement } from 'react';
import type { Entities } from '@gobbit/shared';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Icon } from '../ui/icons/Icon';
import { CARD_COPY, type CardCopy } from './card-copy';

export type EntityKind = keyof Entities;

const KINDS: [EntityKind, keyof CardCopy][] = [
  ['phones', 'entityPhone'],
  ['addresses', 'entityAddress'],
  ['hours', 'entityHours'],
  ['prices', 'entityPrice'],
  ['dates', 'entityDate'],
  ['people', 'entityPerson'],
  ['urls', 'entityLink'],
];

/**
 * D107: the extracted details, one chip per value, so a reviewer can check them at a glance.
 * With `onRemove` (the editor, FR-012) each chip gets a remove button; details are never added.
 */
export function EntityChips({
  entities,
  onRemove,
}: {
  entities: Entities;
  onRemove?: (kind: EntityKind, index: number) => void;
}): ReactElement | null {
  const frame = useFrameLanguage();
  const copy = CARD_COPY[frame];
  const chips = KINDS.flatMap(([kind, labelKey]) =>
    (entities[kind] ?? []).map((value, index) => ({
      key: `${kind}:${index}:${value}`,
      kind,
      index,
      label: copy[labelKey] as string,
      value,
    })),
  );
  if (chips.length === 0) return null;
  return (
    <ul className="entity-chips" aria-label={copy.extractedDetails}>
      {chips.map((chip) => (
        <li key={chip.key} className="chip chip--small entity-chips__chip" dir="auto">
          <span className="entity-chips__kind">{chip.label}</span> {chip.value}
          {onRemove && (
            <button
              type="button"
              className="entity-chips__remove"
              aria-label={copy.removeEntity(chip.label, chip.value)}
              onClick={() => onRemove(chip.kind, chip.index)}
            >
              <Icon name="close" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The entities without one value (remove-only editing). */
export function removeEntity(entities: Entities, kind: EntityKind, index: number): Entities {
  const values = entities[kind] ?? [];
  return { ...entities, [kind]: values.filter((_, i) => i !== index) };
}
