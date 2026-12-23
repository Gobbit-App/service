import { QUEUES } from '../jobs/queues.js';
import { countOverflow } from './registry.js';

export const QUEUE_NAMES: readonly string[] = Object.values(QUEUES);
export const MAIL_KINDS = ['sign_in', 'invite', 'waitlist', 'reminder', 'other'] as const;
export const LIMITERS = ['public', 'search', 'invite', 'landing', 'waitlist', 'report'] as const;
export const DOMAIN_STATUSES = ['pending', 'active', 'failed'] as const;
export const STATUS_CLASSES = ['2xx', '3xx', '4xx', '5xx'] as const;
export const USAGE_RESOURCES = [
  'mail_day',
  'mail_month',
  'cloudinary_credits',
  'cloudinary_storage_bytes',
  'cloudinary_bandwidth_bytes',
  'cloudinary_transformations',
  'model_spend_usd_day',
  'openrouter_balance_usd',
] as const;

/** The value if it is in the set, else `other` (counted as an overflow of `metric`). */
export function labelOr(metric: string, set: readonly string[], value: string): string {
  if (set.includes(value)) return value;
  countOverflow(metric);
  return 'other';
}
