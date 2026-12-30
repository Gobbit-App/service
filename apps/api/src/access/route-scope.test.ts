import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import type { Db } from '@gobbit/db';
import { createApp } from '../app';
import { parseEnv } from '../env';
import { MemoryMailer } from '../mail/memory-mailer';
import { ROUTE_CLASSES, isMainOnlyPath, routeClassOf } from './route-scope';

const CLASSES = ['deck', 'scoped-ok', 'account', 'admin', 'anon', 'auth', 'main-only'];
// Registered only when email-in is configured.
const CONDITIONAL = ['POST /webhooks/resend/inbound'];

const app = createApp({
  db: {} as unknown as Db,
  pool: {} as unknown as pg.Pool,
  env: parseEnv({ NODE_ENV: 'test', DATABASE_URL: 'postgres://stub@localhost:5432/stub' }),
  mailer: new MemoryMailer(),
});
const routes = [
  ...new Set(app.routes.filter((r) => r.method !== 'ALL').map((r) => `${r.method} ${r.path}`)),
];

describe('route classes (D599, SC-002)', () => {
  it('gives every route exactly one known class', () => {
    expect(routes.length).toBeGreaterThan(100);
    const unclassified = routes.filter((r) => !ROUTE_CLASSES[r]);
    expect(unclassified).toEqual([]);
    for (const cls of Object.values(ROUTE_CLASSES)) expect(CLASSES).toContain(cls);
  });

  it('has no entry for a route that does not exist', () => {
    const stale = Object.keys(ROUTE_CLASSES).filter(
      (k) => !routes.includes(k) && !CONDITIONAL.includes(k),
    );
    expect(stale).toEqual([]);
  });

  it('classes the D599 non-deck routes as listed', () => {
    const expected: Record<string, string[]> = {
      'scoped-ok': [
        'GET /me',
        'PUT /me/analytics-consent',
        'PUT /me/reader-language',
        'GET /me/pending',
        'POST /me/push-subscriptions',
        'DELETE /me/push-subscriptions',
        'POST /me/push-subscriptions/test',
        'POST /members/lookup',
        'GET /shares/:id',
        'POST /shares/:id/retry',
        'POST /ingest',
        'GET /ingest/:id',
        'GET /invites/preview',
        'POST /invite-links/accept',
        'POST /auth/logout',
        'GET /decks',
      ],
      account: [
        'GET /me/notification-preferences',
        'PUT /me/notification-preferences',
        'PATCH /me/profile',
        'POST /me/avatar/sign',
        'POST /me/avatar/assets',
        'POST /me/username/check',
        'PUT /me/own-deck-note',
        'GET /me/ingest-tokens',
        'POST /me/ingest-tokens',
        'DELETE /me/ingest-tokens/:id',
        'GET /me/export',
        'GET /me/deletion',
        'POST /me/deletion',
        'POST /auth/reopen',
        'POST /auth/logout-all',
        'POST /auth/token-exchange',
        'POST /decks',
        'POST /decks/:id/handoff',
      ],
      admin: routes.filter((r) => r.split(' ')[1].startsWith('/admin/')),
      'main-only': [
        'GET /auth/google/start',
        'GET /auth/google/callback',
        'GET /welcome',
        'POST /welcome',
        'POST /webhooks/resend/inbound',
      ],
      anon: ['GET /config', 'GET /health', 'POST /waitlist', 'GET /public/:slug'],
      auth: ['POST /auth/magic-link', 'GET /auth/callback'],
    };
    for (const [cls, list] of Object.entries(expected)) {
      for (const r of list) expect(ROUTE_CLASSES[r], r).toBe(cls);
    }
  });

  it('classes the deck-id routes as deck', () => {
    const notDeck = routes
      .filter((r) => /^\w+ \/(decks\/:id(\/|$)|items\/)/.test(r))
      .filter((r) => ROUTE_CLASSES[r] !== 'deck' && r !== 'POST /decks/:id/handoff');
    expect(notDeck).toEqual([]);
  });

  it('looks a route up and knows the main-only paths', () => {
    expect(routeClassOf('GET', '/items/:id')).toBe('deck');
    expect(routeClassOf('GET', '/nope')).toBeUndefined();
    expect(isMainOnlyPath('/welcome')).toBe(true);
    expect(isMainOnlyPath('/welcome/')).toBe(true);
    expect(isMainOnlyPath('/privacy')).toBe(true);
    expect(isMainOnlyPath('/webhooks/resend/inbound')).toBe(true);
    expect(isMainOnlyPath('/webhooks/other')).toBe(true);
    expect(isMainOnlyPath('/auth/google/callback')).toBe(true);
    expect(isMainOnlyPath('/auth/callback')).toBe(false);
    expect(isMainOnlyPath('/me')).toBe(false);
  });
});
