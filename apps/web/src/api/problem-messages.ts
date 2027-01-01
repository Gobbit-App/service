import type { Language } from '@gobbit/shared/i18n';
import { isApiError, isNotSetUp } from './api-error';
import { PROBLEM_COPY } from './problem-copy';

export {
  GENERIC_SAVE_ERROR,
  LIFECYCLE_PROBLEM_COPY,
  PROBLEM_COPY,
  SURVEY_PROBLEM_COPY,
} from './problem-copy';

/** Field-level messages the API attaches to a problem (`errors[].message`). */
function fieldMessages(errors: unknown): string[] {
  if (!Array.isArray(errors)) return [];
  return errors.flatMap((entry: unknown) => {
    const message = (entry as { message?: unknown } | null)?.message;
    return typeof message === 'string' ? [message] : [];
  });
}

/**
 * Messages to show for a failed save. English: the API's field messages, else the problem
 * detail, else its title, else a generic line. Hebrew: only our own copy (D592).
 */
export function problemMessages(err: unknown, language: Language = 'en'): string[] {
  const copy = PROBLEM_COPY[language];
  if (!isApiError(err) || !err.problem) return [copy.generic];
  if (isNotSetUp(err)) return [copy.notSetUp];
  const known = err.problem.type ? copy.types[err.problem.type] : undefined;
  if (known) return [known];
  if (language !== 'en') return [copy.generic];
  const fields = fieldMessages(err.problem.errors);
  if (fields.length > 0) return fields;
  return [err.problem.detail || err.problem.title || copy.generic];
}

/** The line a failed lifecycle action shows: known problem copy, else the generic fallbacks. */
export function lifecycleErrorMessage(err: unknown, fallback: string, language: Language): string {
  const copy = PROBLEM_COPY[language];
  if (!isApiError(err)) return `${fallback} ${copy.connection}`;
  if (isNotSetUp(err)) return copy.notSetUp;
  const known = err.problem?.type ? copy.types[err.problem.type] : undefined;
  if (known) return known;
  if (err.status === 403) return copy.forbidden;
  if (err.status === 404) return copy.notFound;
  return language === 'en' ? (err.problem?.detail ?? fallback) : fallback;
}
