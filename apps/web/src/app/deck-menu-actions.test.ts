import { describe, expect, it, vi } from 'vitest';
import { menuActions } from './deck-menu-actions';

const base = { isPlatformAdmin: false, onAbout: vi.fn() };
const byKey = (actions: ReturnType<typeof menuActions>, key: string) =>
  actions.find((a) => a.key === key);

describe('menuActions (D276)', () => {
  it('gives deck owners Profile, Settings, Saved, Upcoming, Activity and About, in order', () => {
    const actions = menuActions({ ...base, deck: { slug: 'family', role: 'owner' } });
    expect(actions.map((a) => a.label)).toEqual([
      'Profile',
      'Deck settings',
      'Settings',
      'Saved',
      'Upcoming',
      'Activity',
      'About',
    ]);
    expect(byKey(actions, 'deck-settings')?.href).toBe('/d/family/settings');
    expect(byKey(actions, 'settings')?.href).toBe('/settings');
    expect(byKey(actions, 'saved')).toMatchObject({ href: '/saved', icon: 'star' });
    expect(byKey(actions, 'upcoming')?.href).toBe('/d/family/upcoming');
    expect(byKey(actions, 'activity')?.href).toBe('/d/family/log');
  });

  it('gives editors Upcoming (their own reminders) but not Activity', () => {
    const labels = menuActions({ ...base, deck: { slug: 'family', role: 'editor' } }).map(
      (a) => a.label,
    );
    expect(labels).toEqual(['Profile', 'Deck settings', 'Settings', 'Saved', 'Upcoming', 'About']);
  });

  it('hides Upcoming and Activity from readers', () => {
    const labels = menuActions({ ...base, deck: { slug: 'family', role: 'reader' } }).map(
      (a) => a.label,
    );
    expect(labels).toEqual(['Profile', 'Deck settings', 'Settings', 'Saved', 'About']);
  });

  it('opens account settings off a deck', () => {
    const actions = menuActions(base);
    expect(byKey(actions, 'settings')?.href).toBe('/settings');
    expect(byKey(actions, 'deck-settings')).toBeUndefined();
    expect(byKey(actions, 'saved')?.href).toBe('/saved');
  });

  it('names Saved in the deck language, after Settings', () => {
    const actions = menuActions({ ...base, language: 'he' });
    const settings = actions.findIndex((a) => a.key === 'settings');
    expect(actions[settings + 1]).toMatchObject({ key: 'saved', label: 'שמורים' });
  });

  it('adds Waitlist for platform admins', () => {
    const labels = menuActions({ ...base, isPlatformAdmin: true }).map((a) => a.label);
    expect(labels).toEqual(['Profile', 'Settings', 'Saved', 'Waitlist', 'About']);
  });

  it('opens the profile with the avatar and the email, and has no Sign out', () => {
    const me = { id: 'u1', initials: 'AB' };
    const actions = menuActions({ ...base, email: 'me@example.com', me });
    expect(byKey(actions, 'profile')).toMatchObject({
      key: 'profile',
      href: '/settings/profile',
      detail: 'me@example.com',
      avatar: me,
    });
    expect(actions.some((a) => a.key === 'sign-out')).toBe(false);
  });

  it('opens About last without a pending update (D354)', () => {
    const onAbout = vi.fn();
    const about = menuActions({ ...base, onAbout }).at(-1);
    expect(about).toMatchObject({ key: 'about', label: 'About', icon: 'info' });
    about?.onSelect?.();
    expect(onAbout).toHaveBeenCalledOnce();
  });

  it('puts Update Gobbit last, on the accent, only while a new version is pending', () => {
    expect(menuActions(base).some((a) => a.key === 'update')).toBe(false);
    const onUpdate = vi.fn();
    const last = menuActions({ ...base, onUpdate }).at(-1);
    expect(last).toMatchObject({
      key: 'update',
      label: 'Update Gobbit',
      icon: 'refresh',
      tone: 'accent',
    });
    last?.onSelect?.();
    expect(onUpdate).toHaveBeenCalledOnce();
  });
});
