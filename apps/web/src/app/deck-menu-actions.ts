import type { Deck } from '@gobbit/shared';
import { can } from '@gobbit/shared/authz';
import type { Language } from '@gobbit/shared/i18n';
import type { AvatarMember } from '../ui/Avatar';
import type { MenuAction } from '../ui/MoreMenu';
import { deckHref } from '../ui/chip-order';
import { APP_COPY } from './app-copy';

export interface MenuActionsInput {
  /** The deck the page belongs to; absent on the deck list and `/settings`. */
  deck?: Pick<Deck, 'slug' | 'role'>;
  isPlatformAdmin: boolean;
  /** Signed-in email, shown under "Profile"; unknown while `/me` loads. */
  email?: string;
  /** The member's avatar for the Profile item; unknown while `/me` loads. */
  me?: AvatarMember;
  /** D354: opens the About sheet. */
  onAbout: () => void;
  /** Reloads into a waiting new version; present only while one is pending. */
  onUpdate?: (() => void) | null;
  language?: Language;
}

/**
 * D276: the bottom bar's ⋯ menu, in order: Profile (avatar + email; Sign out lives on the
 * profile page), Deck settings (on a deck),
 * Settings (the app, D717), Saved (067), Upcoming reminders (`item.update`,
 * 037), Activity (`event.list`, D188), Waitlist (platform admins, 032), About (D354), and last,
 * on an accent fill, Update Gobbit (only while a new version waits).
 */
export function menuActions({
  deck,
  isPlatformAdmin,
  email,
  me,
  onAbout,
  onUpdate,
  language = 'en',
}: MenuActionsInput): MenuAction[] {
  const copy = APP_COPY[language];
  const actions: MenuAction[] = [];
  actions.push({
    key: 'profile',
    label: copy.profile,
    icon: 'user',
    avatar: me,
    detail: email,
    href: '/settings/profile',
  });
  if (deck) {
    actions.push({
      key: 'deck-settings',
      label: copy.deckSettings,
      icon: 'list',
      href: deckHref(deck.slug, 'settings'),
    });
  }
  actions.push({ key: 'settings', label: copy.settings, icon: 'settings', href: '/settings' });
  actions.push({ key: 'saved', label: copy.saved, icon: 'star', href: '/saved' });
  if (deck && can(deck.role, 'item.update')) {
    actions.push({
      key: 'upcoming',
      label: copy.upcoming,
      icon: 'clock',
      href: deckHref(deck.slug, 'upcoming'),
    });
  }
  if (deck && can(deck.role, 'event.list')) {
    actions.push({
      key: 'activity',
      label: copy.activity,
      icon: 'history',
      href: deckHref(deck.slug, 'log'),
    });
  }
  if (isPlatformAdmin) {
    actions.push({ key: 'waitlist', label: copy.waitlist, icon: 'list', href: '/admin/waitlist' });
  }
  actions.push({ key: 'about', label: copy.about, icon: 'info', onSelect: onAbout });
  if (onUpdate) {
    actions.push({
      key: 'update',
      label: copy.update,
      icon: 'refresh',
      detail: copy.updateDetail,
      tone: 'accent',
      onSelect: onUpdate,
    });
  }
  return actions;
}
