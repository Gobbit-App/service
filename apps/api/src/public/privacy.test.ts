import { describe, expect, it } from 'vitest';
import { privacyPage, type PrivacyView } from './privacy';

const OFF: PrivacyView['config'] = {
  search: { semantic: false, ask: false },
  ingest: { enabled: false, emailDomain: null, shortcutUrl: null },
  push: null,
  analytics: null,
  auth: { google: false },
};
const page = (config: Partial<PrivacyView['config']> = {}) =>
  privacyPage({
    origin: 'https://app.test',
    config: { ...OFF, ...config },
    days: { SESSION_TTL_DAYS: 41, USERNAME_HOLD_DAYS: 43 },
  });

describe('privacyPage (E7a)', () => {
  it('names both contacts, the stored form of the password and the configured periods', () => {
    const html = page();
    expect(html).toContain('href="mailto:admin@thegobbit.app"');
    expect(html).toContain('href="mailto:takedown@thegobbit.app"');
    expect(html).toContain('<section id="take-down">');
    expect(html).toContain('Argon2id');
    expect(html).toContain('recovery codes, only as hashes');
    expect(html).toContain('another cookie keeps that choice for 14 days');
    expect(html).toContain('Grafana Cloud');
    expect(html).toContain('41 days');
    expect(html).toContain('43 days');
    expect(html).toContain('database backups for 30 days');
    expect(html).toContain('sign-in links are deleted 3 days after the link expires');
    expect(html).toContain('<link rel="canonical" href="https://app.test/privacy">');
  });

  it('leaves out services this server does not use', () => {
    expect(page()).not.toMatch(/OpenRouter|push service|for each device|Google|we count/);
  });

  it('names each service that is on', () => {
    expect(page({ auth: { google: true } })).toContain('Google sign-in');
    expect(page({ push: { publicKey: 'k' } })).toContain('push service');
    expect(page({ push: { publicKey: 'k' } })).toContain('for each device');
    const searchOnly = page({ search: { semantic: true, ask: false } });
    expect(searchOnly).toContain('OpenRouter');
    expect(searchOnly).not.toMatch(/when you use Ask|smart sharing/);
  });

  it('carries no script or tracker', () => {
    expect(page()).not.toContain('<script');
  });
});
