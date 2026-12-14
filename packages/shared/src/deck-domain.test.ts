import { describe, expect, it } from 'vitest';
import {
  adminDomainListSchema,
  assignDomainSchema,
  assignRefusals,
  deckDomainSchema,
  hostSchema,
  restoreRefusals,
} from './deck-domain';
import { problemSchema } from './schemas/problem';
import { deckSchema } from './schemas/deck';
import { appConfigSchema } from './schemas/config';

const id = '3f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f607';

describe('deck domain schemas', () => {
  it('accepts a domain with or without url and rejects an unknown status', () => {
    expect(
      deckDomainSchema.safeParse({ hostname: 'a.example.com', status: 'pending' }).success,
    ).toBe(true);
    expect(
      deckDomainSchema.parse({
        hostname: 'a.example.com',
        status: 'active',
        url: 'https://a.example.com',
      }).url,
    ).toBe('https://a.example.com');
    expect(deckDomainSchema.safeParse({ hostname: 'a', status: 'gone' }).success).toBe(false);
  });

  it('validates the assign body', () => {
    expect(assignDomainSchema.safeParse({ deckId: id, hostname: 'a.example.com' }).success).toBe(
      true,
    );
    expect(assignDomainSchema.safeParse({ deckId: 'x', hostname: 'a.example.com' }).success).toBe(
      false,
    );
    expect(assignDomainSchema.safeParse({ deckId: id }).success).toBe(false);
  });

  it('validates the admin list', () => {
    const row = {
      id,
      deck: { id, name: 'D', slug: 'd', visibility: 'communal' },
      hostname: 'a.example.com',
      status: 'failed',
      checkedAt: null,
      statusChangedAt: '2026-01-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    expect(
      adminDomainListSchema.safeParse({ configured: true, cnameTarget: 'x.y', domains: [row] })
        .success,
    ).toBe(true);
    expect(
      adminDomainListSchema.safeParse({ configured: false, cnameTarget: null, domains: [] })
        .success,
    ).toBe(true);
    expect(adminDomainListSchema.safeParse({ configured: true, domains: [] }).success).toBe(false);
  });

  it('lists the refusal reasons', () => {
    expect([...assignRefusals]).toEqual([
      'personal_deck',
      'apex',
      'invalid_hostname',
      'main_domain',
      'hostname_taken',
      'deck_has_domain',
      'deck_not_found',
      'not_configured',
      'provider_error',
    ]);
    expect([...restoreRefusals]).toEqual(['not_ready', 'not_failed', 'provider_error']);
  });

  it('config host is nullable', () => {
    expect(hostSchema.safeParse(null).success).toBe(true);
    expect(
      hostSchema.safeParse({
        deckId: id,
        slug: 'd',
        name: 'D',
        language: 'he',
        mainUrl: 'https://m.example',
      }).success,
    ).toBe(true);
    expect(hostSchema.safeParse({ deckId: id }).success).toBe(false);
  });

  it('deck and config DTOs carry domain and host; the problem carries mainUrl', () => {
    expect(deckSchema.shape.domain.safeParse(null).success).toBe(true);
    expect(deckSchema.shape.domain.safeParse(undefined).success).toBe(false);
    expect(appConfigSchema.shape.host.safeParse(null).success).toBe(true);
    const p = {
      type: '/problems/account-action',
      title: 'x',
      status: 403,
      mainUrl: 'https://m.example',
    };
    expect(problemSchema.parse(p).mainUrl).toBe('https://m.example');
  });
});
