/** Link payload with optional preview metadata. */
export type LinkPayload = {
  url: string;
  preview?: {
    title?: string;
    description?: string;
    image?: string;
    /** D163: the stored copy of `image` (server-owned) and its dimensions. */
    publicId?: string;
    width?: number;
    height?: number;
  };
};

/** Image payload with public ID, optional alt text (D206) and, since 012, the stored dimensions. */
export type ImagePayload = { publicId: string; alt?: string; width?: number; height?: number };

/** Table payload with columns and rows. */
export type TablePayload = { columns: string[]; rows: string[][] };

/** Single calculator field. */
export type CalcField = {
  key: string;
  label: string;
  unit?: string;
  default?: number;
};

/** Calculator payload with fields and expression. */
export type CalcPayload = {
  fields: CalcField[];
  expression: string;
  resultLabel: string;
};

/**
 * Type guard to check if a value is a record object.
 */
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Narrows unknown payload into LinkPayload or null.
 */
export function asLinkPayload(p: unknown): LinkPayload | null {
  if (!isRecord(p)) return null;
  if (typeof p.url !== 'string') return null;

  const result: LinkPayload = { url: p.url };

  if (isRecord(p.preview)) {
    const preview: LinkPayload['preview'] = {};
    if (typeof p.preview.title === 'string') preview.title = p.preview.title;
    if (typeof p.preview.description === 'string') {
      preview.description = p.preview.description;
    }
    if (typeof p.preview.image === 'string') preview.image = p.preview.image;
    if (typeof p.preview.publicId === 'string' && p.preview.publicId !== '') {
      preview.publicId = p.preview.publicId;
      // Both or neither, as for image cards.
      if (isDimension(p.preview.width) && isDimension(p.preview.height)) {
        preview.width = p.preview.width;
        preview.height = p.preview.height;
      }
    }

    if (Object.keys(preview).length > 0) {
      result.preview = preview;
    }
  }

  return result;
}

function isDimension(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v > 0;
}

/**
 * Narrows unknown payload into ImagePayload or null.
 */
export function asImagePayload(p: unknown): ImagePayload | null {
  if (!isRecord(p)) return null;
  if (typeof p.publicId !== 'string' || p.publicId === '') return null;
  if (p.alt !== undefined && typeof p.alt !== 'string') return null;

  const result: ImagePayload = { publicId: p.publicId };
  if (typeof p.alt === 'string') result.alt = p.alt;
  // Both or neither: one dimension alone can't reserve a box.
  if (isDimension(p.width) && isDimension(p.height)) {
    result.width = p.width;
    result.height = p.height;
  }
  return result;
}

/** D398: a photo card holds 1–8 photos in display order; the first is the cover. */
export type MediaImagesPayload = { kind: 'image'; images: ImagePayload[] };

/** D386: a PDF, audio or video card holds one file and its server-owned display facts. */
export type MediaFilePayload = {
  kind: 'pdf' | 'audio' | 'video';
  publicId: string;
  alt?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  pages?: number;
  /** Members only (D397); the server sets it from the stored file. */
  fileName?: string;
};

export type MediaPayload = MediaImagesPayload | MediaFilePayload;

/** D387: items cached by a pre-045 build say `image`; they read as media. */
export function isMediaType(type: string): boolean {
  return type === 'media' || type === 'image';
}

/**
 * Narrows unknown payload into a MediaPayload or null. A pre-045 flat photo payload (persisted
 * query cache, D387) reads as a one-photo gallery; photos that don't parse are skipped.
 */
export function asMediaPayload(p: unknown): MediaPayload | null {
  if (!isRecord(p)) return null;
  if (p.kind === undefined) {
    const legacy = asImagePayload(p);
    return legacy ? { kind: 'image', images: [legacy] } : null;
  }
  if (p.kind === 'image') {
    if (!Array.isArray(p.images)) return null;
    const images = p.images.map(asImagePayload).filter((i): i is ImagePayload => i !== null);
    return images.length > 0 ? { kind: 'image', images } : null;
  }
  if (p.kind !== 'pdf' && p.kind !== 'audio' && p.kind !== 'video') return null;
  if (typeof p.publicId !== 'string' || p.publicId === '') return null;
  const result: MediaFilePayload = { kind: p.kind, publicId: p.publicId };
  if (typeof p.alt === 'string') result.alt = p.alt;
  if (isDimension(p.width) && isDimension(p.height)) {
    result.width = p.width;
    result.height = p.height;
  }
  if (isDimension(p.durationMs)) result.durationMs = p.durationMs;
  if (isDimension(p.pages)) result.pages = p.pages;
  if (typeof p.fileName === 'string' && p.fileName !== '') result.fileName = p.fileName;
  return result;
}

/**
 * Narrows unknown payload into TablePayload or null.
 */
export function asTablePayload(p: unknown): TablePayload | null {
  if (!isRecord(p)) return null;

  if (!Array.isArray(p.columns)) return null;
  if (p.columns.length === 0) return null;
  if (!p.columns.every((col) => typeof col === 'string')) return null;

  const columnCount = p.columns.length;

  if (!Array.isArray(p.rows)) return null;
  for (const row of p.rows) {
    if (!Array.isArray(row) || !row.every((cell) => typeof cell === 'string')) {
      return null;
    }
  }

  const rows = p.rows.map((row) => {
    const adjustedRow = [...row];
    if (adjustedRow.length < columnCount) {
      adjustedRow.push(...Array(columnCount - adjustedRow.length).fill(''));
    } else if (adjustedRow.length > columnCount) {
      adjustedRow.length = columnCount;
    }
    return adjustedRow;
  });

  return { columns: p.columns, rows };
}

/**
 * Narrows unknown payload into CalcPayload or null.
 */
export function asCalcPayload(p: unknown): CalcPayload | null {
  if (!isRecord(p)) return null;

  if (typeof p.expression !== 'string') return null;
  if (typeof p.resultLabel !== 'string') return null;

  if (!Array.isArray(p.fields) || p.fields.length === 0) return null;

  const fields: CalcField[] = [];

  for (const field of p.fields) {
    if (!isRecord(field)) return null;
    if (typeof field.key !== 'string') return null;
    if (typeof field.label !== 'string') return null;

    const calcField: CalcField = { key: field.key, label: field.label };

    if (field.unit !== undefined) {
      if (typeof field.unit !== 'string') return null;
      calcField.unit = field.unit;
    }

    if (field.default !== undefined) {
      if (typeof field.default !== 'number' || !Number.isFinite(field.default)) return null;
      calcField.default = field.default;
    }

    fields.push(calcField);
  }

  return { fields, expression: p.expression, resultLabel: p.resultLabel };
}

/** 042: the reader's view of an event payload (notify settings are not shown on the card). */
export type EventCardPayload = {
  allDay: boolean;
  start: string;
  end?: string;
  timeZone: string;
  /** D402: `start`/`end` hold the current or next occurrence of a yearly event. */
  repeat?: 'yearly';
  location?: string;
  /** The optional link, read with the link card's rules. */
  link?: LinkPayload;
};

/** 056: the reader's view of a survey payload. */
export type SurveyCardPayload = {
  answers: string[];
  multi: boolean;
  allowOther: boolean;
  anonymous: boolean;
  deadline: string | null;
};

export function asSurveyPayload(p: unknown): SurveyCardPayload | null {
  if (!isRecord(p) || !Array.isArray(p.answers) || !p.answers.every((a) => typeof a === 'string'))
    return null;
  return {
    answers: p.answers,
    multi: p.multi === true,
    allowOther: p.allowOther === true,
    anonymous: p.anonymous !== false,
    deadline: typeof p.deadline === 'string' ? p.deadline : null,
  };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Narrows unknown payload into an EventCardPayload or null (a timed start is an instant, an
 * all-day one a `YYYY-MM-DD` date).
 */
export function asEventPayload(p: unknown): EventCardPayload | null {
  if (!isRecord(p)) return null;
  const { allDay, timeZone, start, end } = p;
  if (typeof allDay !== 'boolean' || typeof timeZone !== 'string') return null;
  const validTime = (v: unknown): v is string =>
    typeof v === 'string' && (allDay ? ISO_DATE_RE.test(v) : !Number.isNaN(Date.parse(v)));
  if (!validTime(start)) return null;
  if (end !== undefined && !validTime(end)) return null;

  const result: EventCardPayload = { allDay, start, timeZone };
  if (typeof end === 'string') result.end = end;
  if (p.repeat === 'yearly') result.repeat = 'yearly';
  if (typeof p.location === 'string' && p.location.trim() !== '') result.location = p.location;
  const link = typeof p.url === 'string' ? asLinkPayload({ url: p.url, preview: p.preview }) : null;
  if (link) result.link = link;
  return result;
}
