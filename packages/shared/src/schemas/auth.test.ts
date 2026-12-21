import { describe, expect, it } from 'vitest';
import {
  googleCallbackQuerySchema,
  googleStartQuerySchema,
  magicLinkRequestSchema,
  NEXT_PATH_MAX,
} from './auth';
import { appConfigSchema } from './config';

describe('magicLinkRequestSchema', () => {
  it('accepts an email without next', () => {
    expect(magicLinkRequestSchema.parse({ email: 'a@example.com' })).toEqual({
      email: 'a@example.com',
    });
  });

  it('accepts a next path', () => {
    const parsed = magicLinkRequestSchema.parse({ email: 'a@example.com', next: '/d/family' });
    expect(parsed.next).toBe('/d/family');
  });

  it('rejects a next longer than the cap', () => {
    const next = `/${'a'.repeat(NEXT_PATH_MAX)}`;
    expect(magicLinkRequestSchema.safeParse({ email: 'a@example.com', next }).success).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(magicLinkRequestSchema.safeParse({ email: 'a@example.com', x: 1 }).success).toBe(false);
  });

  it('accepts an optional bounded invite token', () => {
    expect(magicLinkRequestSchema.parse({ email: 'a@example.com', invite: 'tok' }).invite).toBe(
      'tok',
    );
    for (const invite of ['', 'a'.repeat(257)])
      expect(magicLinkRequestSchema.safeParse({ email: 'a@example.com', invite }).success).toBe(
        false,
      );
  });
});

describe('appConfigSchema', () => {
  const OFF = { semantic: false, ask: false };
  const INGEST_OFF = { enabled: false, emailDomain: null, shortcutUrl: null };
  const MEDIA = { maxBytes: { image: 1, pdf: 2, audio: 3, video: 4 } };

  it('allows a missing cloud name', () => {
    expect(
      appConfigSchema.parse({
        cloudinaryCloudName: null,
        commit: 'dev',
        search: OFF,
        ingest: INGEST_OFF,
        analytics: null,
        push: null,
        auth: { google: false },
        host: null,
        media: MEDIA,
      }).commit,
    ).toBe('dev');
  });

  it('strips anything that is not part of the public config', () => {
    const parsed = appConfigSchema.parse({
      cloudinaryCloudName: 'demo',
      commit: 'abc',
      search: OFF,
      ingest: INGEST_OFF,
      analytics: { siteId: 'site-1', host: 'gobbit.example', secret: 'nope' },
      push: { publicKey: 'pub', privateKey: 'nope' },
      auth: { google: false },
      host: null,
      media: MEDIA,
      apiSecret: 'nope',
    });
    expect(parsed).toEqual({
      cloudinaryCloudName: 'demo',
      commit: 'abc',
      search: OFF,
      ingest: INGEST_OFF,
      analytics: { siteId: 'site-1', host: 'gobbit.example' },
      push: { publicKey: 'pub' },
      auth: { google: false },
      host: null,
      media: MEDIA,
    });
  });
});

describe('058 google schemas', () => {
  const base = {
    cloudinaryCloudName: null,
    commit: 'dev',
    search: { semantic: false, ask: false },
    ingest: { enabled: false, emailDomain: null, shortcutUrl: null },
    analytics: null,
    push: null,
    host: null,
    media: { maxBytes: { image: 1, pdf: 2, audio: 3, video: 4 } },
  };

  it('config carries auth.google and requires it', () => {
    expect(appConfigSchema.parse({ ...base, auth: { google: true } }).auth.google).toBe(true);
    expect(appConfigSchema.safeParse(base).success).toBe(false);
  });

  it('start query bounds next and invite', () => {
    expect(googleStartQuerySchema.safeParse({ next: '/d/x', invite: 'tok' }).success).toBe(true);
    const next = `/${'a'.repeat(NEXT_PATH_MAX)}`;
    expect(googleStartQuerySchema.safeParse({ next }).success).toBe(false);
    expect(googleStartQuerySchema.safeParse({ invite: 'a'.repeat(257) }).success).toBe(false);
  });

  it('callback query bounds code, state and error', () => {
    expect(googleCallbackQuerySchema.safeParse({ error: 'access_denied' }).success).toBe(true);
    for (const k of ['code', 'state', 'error'])
      expect(googleCallbackQuerySchema.safeParse({ [k]: 'a'.repeat(2049) }).success).toBe(false);
  });
});
