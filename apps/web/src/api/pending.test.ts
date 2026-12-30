import { describe, expect, it } from 'vitest';
import type { PendingItem } from '@gobbit/shared/reminders';
import { NOTIFICATIONS_COPY } from '../notifications/notifications-copy';
import { bellState } from './pending';

const entry = (overdue: boolean): PendingItem => ({
  kind: 'reminder',
  itemId: '00000000-0000-4000-8000-000000000001',
  title: 'Bins',
  deck: { slug: 'home', name: 'Home' },
  deadline: '2026-11-05T09:00:00.000Z',
  revealAt: '2026-11-04T09:00:00.000Z',
  overdue,
});

describe('bellState (037, D298)', () => {
  it('names the bell in the language it is given, with a Hebrew singular (061)', () => {
    const list = { items: [entry(true)], upcoming: [], comingUp: [], reportsFixed: [] };
    expect(bellState(list, NOTIFICATIONS_COPY.he).label).toBe('התראות, אחת ממתינה, אחת באיחור');
  });

  it('is plain "Notifications" with no light while nothing waits (or before loading)', () => {
    expect(bellState(undefined)).toEqual({ light: 'none', label: 'Notifications' });
    expect(
      bellState({ items: [], upcoming: [entry(false)], comingUp: [], reportsFixed: [] }),
    ).toEqual({
      light: 'none',
      label: 'Notifications',
    });
  });

  it('lights up and counts what is pending', () => {
    expect(
      bellState({
        items: [entry(false), entry(false)],
        upcoming: [],
        comingUp: [],
        reportsFixed: [],
      }),
    ).toEqual({
      light: 'pending',
      label: 'Notifications, 2 pending',
    });
  });

  it('turns to overdue once one is late and counts it', () => {
    expect(
      bellState({
        items: [entry(true), entry(false)],
        upcoming: [],
        comingUp: [],
        reportsFixed: [],
      }),
    ).toEqual({
      light: 'overdue',
      label: 'Notifications, 2 pending, 1 overdue',
    });
  });

  it('never counts fixed reports (064)', () => {
    const fixed = {
      reportId: '00000000-0000-4000-8000-000000000002',
      itemId: '00000000-0000-4000-8000-000000000001',
      deckSlug: 'home',
      title: 'Bins',
      closedAt: '2026-11-05T09:00:00.000Z',
    };
    expect(bellState({ items: [], upcoming: [], comingUp: [], reportsFixed: [fixed] })).toEqual({
      light: 'none',
      label: 'Notifications',
    });
  });
});
