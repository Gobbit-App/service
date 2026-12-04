import { lazy, type ComponentType } from 'react';
import type { ItemType } from '@gobbit/shared';
import { LinkEditorFields } from './LinkEditorFields';
import { MediaFields } from './MediaFields';
import { TextFields } from './TextFields';
import type { FieldsProps } from './types';

/** Table and calc load on demand; calc shares the mathjs chunk with `CalcCard` (R5). */
const TableFields = lazy(async () => ({ default: (await import('./TableFields')).TableFields }));
const CalcFields = lazy(async () => ({ default: (await import('./CalcFields')).CalcFields }));
const ReminderFields = lazy(async () => ({
  default: (await import('./ReminderFields')).ReminderFields,
}));
const EventFields = lazy(async () => ({ default: (await import('./EventFields')).EventFields }));
const SurveyFields = lazy(async () => ({
  default: (await import('./SurveyFields')).SurveyFields,
}));

/**
 * D138: one payload editor per card type (`media` since 045, was `image` since 008, D133).
 * Typed loosely at the seam; each entry is typed against its own payload.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const fieldsByType: Record<ItemType, ComponentType<FieldsProps<any>>> = {
  text: TextFields,
  link: LinkEditorFields,
  media: MediaFields,
  table: TableFields,
  calc: CalcFields,
  reminder: ReminderFields,
  event: EventFields,
  survey: SurveyFields,
};
