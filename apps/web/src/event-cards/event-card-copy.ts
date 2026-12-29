import type { Language } from '@gobbit/shared/i18n';
import type { EventStatusLabels } from '@gobbit/shared/event-time';

const en = {
  status: {
    ended: (date) => `Ended · ${date}`,
    now: 'Happening now',
    nowUntil: (until) => `Happening now · until ${until}`,
    today: (when) => `Today · ${when}`,
    tomorrow: (when) => `Tomorrow · ${when}`,
    inDays: (days, when) => `In ${days} days · ${when}`,
  } as EventStatusLabels,
  zoneSuffix: (city: string) => `${city} time`,
  mute: 'Mute notifications',
  unmute: 'Unmute notifications',
  muted: 'Notifications muted',
  unmuted: 'Notifications on',
  muteFailed: "Couldn't mute this event.",
  unmuteFailed: "Couldn't unmute this event.",
};

const he: typeof en = {
  status: {
    ended: (date) => `הסתיים · ${date}`,
    now: 'מתקיים עכשיו',
    nowUntil: (until) => `מתקיים עכשיו · עד ${until}`,
    today: (when) => `היום · ${when}`,
    tomorrow: (when) => `מחר · ${when}`,
    inDays: (days, when) => `בעוד ${days === 2 ? 'יומיים' : `${days} ימים`} · ${when}`,
  },
  zoneSuffix: (city) => `לפי שעון ${city}`,
  mute: 'השתקת ההתראות',
  unmute: 'ביטול השתקת ההתראות',
  muted: 'ההתראות הושתקו',
  unmuted: 'ההתראות פעילות',
  muteFailed: 'לא הצלחנו להשתיק את האירוע.',
  unmuteFailed: 'לא הצלחנו לבטל את השתקת האירוע.',
};

export const EVENT_CARD_COPY: Record<Language, typeof en> = { en, he };
