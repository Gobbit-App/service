import type { Entities, Item, ItemCreateInput, ItemPatch, ItemType } from '@gobbit/shared';
import {
  asCalcPayload,
  asTablePayload,
  asMediaPayload,
  isMediaType,
  type ImagePayload,
  type MediaPayload,
  type TablePayload,
} from '../cards/payload-guards';
import { supportsCover, type CardCover } from '@gobbit/shared/card-cover';
import { normalizeUrlInput } from '../lib/url-input';
import { jsonEqual, sameIds } from './equal';
import {
  newSurveyPayload,
  surveyDraftFromPayload,
  surveyToPayload,
  type SurveyDraftPayload,
} from './survey-draft';
import { blankCalc, blankTable, sampleCalc, sampleTable } from './sample-payloads';
import {
  newReminderPayload,
  reminderDraftFromPayload,
  reminderToPayload,
  type ReminderDraftPayload,
} from './reminder-draft';
import {
  eventDraftFromPayload,
  eventToPayload,
  newEventPayload,
  type EventDraftPayload,
} from './event-draft';
import { previewToPayload, type DraftLinkPreview } from './link-preview-payload';

/** Link payload while editing; unknown keys (e.g. `preview.image` from ingest) are kept. */
export type LinkDraftPayload = {
  url: string;
  preview?: DraftLinkPreview;
  [key: string]: unknown;
};

/** A calc field while editing: unit and default are text inputs ('' = none). */
export type CalcDraftField = { key: string; label: string; unit: string; default: string };

export type CalcDraftPayload = {
  fields: CalcDraftField[];
  expression: string;
  resultLabel: string;
};

export type DraftPayloadByType = {
  text: Record<string, never>;
  link: LinkDraftPayload;
  /** 045 (D398): a photo gallery (one photo until the gallery editor) or one file. */
  media: MediaPayload;
  table: TablePayload;
  calc: CalcDraftPayload;
  /** 037 (D291): deadline as a local date-time while editing. */
  reminder: ReminderDraftPayload;
  /** 042 (D356): times as local inputs while editing, link and notify settings. */
  event: EventDraftPayload;
  survey: SurveyDraftPayload;
};

export type DraftPayload = DraftPayloadByType[ItemType];

/** D137: what the editor holds for any card type (create, edit and the review inline edit). */
export type Draft = {
  type: ItemType;
  title: string;
  body: string;
  payload: DraftPayload;
  categoryIds: string[];
  /** '' = none. */
  sourceUrl: string;
  /** Remove-only (FR-012). */
  entities: Entities | null;
  /** 044: undefined (a pre-044 draft) = unchanged, null = none/removed. Never on link or media. */
  cover?: CardCover | null;
};

export { CREATABLE_TYPES, isCreatableType, type CreatableType } from './creatable-types';

/** A blank payload for a type (also the fallback for an unreadable stored payload). */
export function blankPayload(type: ItemType): DraftPayload {
  switch (type) {
    case 'text':
      return {};
    case 'link':
      return { url: '' };
    case 'media':
      return { kind: 'image', images: [{ publicId: '', alt: '' }] };
    case 'table':
      return blankTable();
    case 'calc':
      return blankCalc();
    case 'reminder':
      return newReminderPayload();
    case 'event':
      return newEventPayload();
    case 'survey':
      return newSurveyPayload();
  }
}

/** D270: what a new card of a type starts with; table and calc start from a sample. */
export function newPayload(type: ItemType): DraftPayload {
  switch (type) {
    case 'table':
      return sampleTable();
    case 'calc':
      return sampleCalc();
    default:
      return blankPayload(type);
  }
}

/** A new card: empty title and body, the type's starting payload (a sample for table/calc). */
export function emptyDraft(type: ItemType, defaultCategoryId: string | null): Draft {
  return {
    type,
    title: '',
    body: '',
    payload: newPayload(type),
    categoryIds: defaultCategoryId ? [defaultCategoryId] : [],
    sourceUrl: '',
    entities: null,
  };
}

/** Switches a new card's type: the payload resets to the type's start, title/body/categories stay. */
export function withType(draft: Draft, type: ItemType): Draft {
  if (draft.type === type) return draft;
  const next = { ...draft, type, payload: newPayload(type) };
  // D412: a type without covers drops the image.
  if (!supportsCover(type)) next.cover = null;
  return next;
}

function calcFieldToDraft(field: {
  key: string;
  label: string;
  unit?: string;
  default?: number;
}): CalcDraftField {
  return {
    key: field.key,
    label: field.label,
    unit: field.unit ?? '',
    default: field.default === undefined ? '' : String(field.default),
  };
}

function payloadFromItem(item: Item): DraftPayload {
  const raw = item.payload;
  switch (canonicalType(item.type)) {
    case 'text':
      return {};
    case 'link': {
      const url = typeof raw['url'] === 'string' ? raw['url'] : '';
      return { ...structuredClone(raw), url } as LinkDraftPayload;
    }
    case 'media':
      return structuredClone(asMediaPayload(raw) ?? blankPayload('media')) as MediaPayload;
    case 'table':
      // Pads rows shorter than the column count (and trims longer ones) so a save is valid.
      return asTablePayload(raw) ?? blankPayload('table');
    case 'calc': {
      const calc = asCalcPayload(raw);
      if (!calc) return blankPayload('calc');
      return {
        fields: calc.fields.map(calcFieldToDraft),
        expression: calc.expression,
        resultLabel: calc.resultLabel,
      };
    }
    case 'reminder':
      return reminderDraftFromPayload(raw);
    case 'event':
      return eventDraftFromPayload(raw);
    case 'survey':
      return surveyDraftFromPayload(raw);
  }
}

/** D387: `image` (items cached or drafts saved by a pre-045 build) is `media`. */
function canonicalType(type: string): ItemType {
  return isMediaType(type) ? 'media' : (type as ItemType);
}

/**
 * D387/FR-021: a draft saved before 045 (`type: 'image'`, flat photo payload) restores as a
 * media card holding that photo. Other drafts are returned unchanged.
 */
export function normalizeDraft(draft: Draft): Draft {
  if ((draft.type as string) !== 'image') return draft;
  const photo = draft.payload as unknown as ImagePayload;
  return {
    ...draft,
    type: 'media',
    payload: {
      kind: 'image',
      images: [{ ...photo, publicId: photo?.publicId ?? '', alt: photo?.alt ?? '' }],
    },
  };
}

export function draftFromItem(item: Item): Draft {
  return {
    type: canonicalType(item.type),
    title: item.title,
    body: item.body,
    payload: payloadFromItem(item),
    categoryIds: [...item.categoryIds],
    sourceUrl: item.sourceUrl ?? '',
    entities: item.entities ? structuredClone(item.entities) : null,
    ...(item.cover ? { cover: { ...item.cover } } : {}),
  };
}

/** Parses a calc default input: '' → undefined, anything else → a number (NaN when invalid). */
export function parseCalcDefault(text: string): number | undefined {
  const trimmed = text.trim();
  return trimmed === '' ? undefined : Number(trimmed);
}

function linkPayload(p: LinkDraftPayload): Record<string, unknown> {
  const { preview, ...rest } = p;
  const out: Record<string, unknown> = { ...rest, url: normalizeUrlInput(p.url) };
  const cleaned = previewToPayload(preview);
  if (cleaned) out['preview'] = cleaned;
  return out;
}

function calcPayload(p: CalcDraftPayload): Record<string, unknown> {
  return {
    fields: p.fields.map((f) => {
      const field: Record<string, unknown> = { key: f.key.trim(), label: f.label };
      if (f.unit.trim() !== '') field['unit'] = f.unit;
      const parsed = parseCalcDefault(f.default);
      if (parsed !== undefined) field['default'] = parsed;
      return field;
    }),
    expression: p.expression.trim(),
    resultLabel: p.resultLabel,
  };
}

/** D206: a blank description is omitted; the renderers fall back to the title. */
function withoutBlankAlt<P extends { alt?: string }>(p: P): Omit<P, 'alt'> | P {
  const { alt, ...rest } = p;
  return alt === undefined || alt.trim() === '' ? rest : { ...rest, alt };
}

/** D398: photos in order, blank descriptions dropped; a photo slot not yet uploaded is skipped. */
function mediaPayload(p: MediaPayload): Record<string, unknown> {
  if (p.kind !== 'image') return withoutBlankAlt(p);
  return {
    kind: 'image',
    images: p.images.filter((img) => img.publicId !== '').map(withoutBlankAlt),
  };
}

/**
 * The payload as the API expects it (normalised URL, D205; empty preview keys, unit, default and
 * image description dropped).
 */
export function toPayload(draft: Pick<Draft, 'type' | 'payload'>): Record<string, unknown> {
  switch (draft.type) {
    case 'text':
      return {};
    case 'link':
      return linkPayload(draft.payload as LinkDraftPayload);
    case 'calc':
      return calcPayload(draft.payload as CalcDraftPayload);
    case 'media':
      return mediaPayload(draft.payload as MediaPayload);
    case 'reminder':
      return reminderToPayload(draft.payload as ReminderDraftPayload);
    case 'event':
      return eventToPayload(draft.payload as EventDraftPayload);
    case 'survey':
      return surveyToPayload(draft.payload as SurveyDraftPayload);
    case 'table':
      return draft.payload as Record<string, unknown>;
  }
}

/** Drops empty kinds so a removal compares and saves compactly. */
export function compactDraftEntities(entities: Entities | null): Entities {
  const out: Record<string, string[]> = {};
  for (const [kind, values] of Object.entries(entities ?? {})) {
    if (Array.isArray(values) && values.length > 0) out[kind] = values;
  }
  return out as Entities;
}

/** POST body for a new card. No `status`: the server default applies (published). */
export function toCreateBody(draft: Draft): ItemCreateInput {
  const body: Record<string, unknown> = {
    type: draft.type,
    title: draft.title.trim(),
    body: draft.body,
    payload: toPayload(draft),
    categoryIds: [...draft.categoryIds],
  };
  const sourceUrl = normalizeUrlInput(draft.sourceUrl);
  if (sourceUrl !== '') body['sourceUrl'] = sourceUrl;
  if (draft.cover) body['cover'] = { publicId: draft.cover.publicId };
  return body as ItemCreateInput;
}

/**
 * Minimal PATCH (D107/D137): only changed fields, `null` when nothing changed. The whole payload
 * on any payload change, the whole entities after a removal, `sourceUrl: null` when cleared.
 * Never `type` or `status`.
 */
export function toPatch(original: Item, draft: Draft): ItemPatch | null {
  const base = draftFromItem(original);
  const patch: ItemPatch = {};

  const title = draft.title.trim();
  if (title !== original.title) patch.title = title;
  if (draft.body !== original.body) patch.body = draft.body;

  // The type is immutable: the payload is always read as the original's type.
  const payload = toPayload({ type: original.type, payload: draft.payload });
  if (!jsonEqual(payload, toPayload(base))) patch.payload = payload;

  if (!sameIds(draft.categoryIds, original.categoryIds)) patch.categoryIds = [...draft.categoryIds];

  const sourceUrl = normalizeUrlInput(draft.sourceUrl);
  if (sourceUrl !== (original.sourceUrl ?? '')) {
    patch.sourceUrl = sourceUrl === '' ? null : sourceUrl;
  }

  const entities = compactDraftEntities(draft.entities);
  if (!jsonEqual(entities, compactDraftEntities(base.entities))) patch.entities = entities;

  // Undefined (a pre-044 draft) is unchanged; dimensions are server-owned, so compare publicId.
  if (
    draft.cover !== undefined &&
    (draft.cover?.publicId ?? null) !== (original.cover?.publicId ?? null)
  ) {
    patch.cover = draft.cover ? { publicId: draft.cover.publicId } : null;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

/** True when the draft differs from its starting point (structurally). */
export function isDirty(draft: Draft, base: Draft): boolean {
  return !jsonEqual(draft, base);
}
