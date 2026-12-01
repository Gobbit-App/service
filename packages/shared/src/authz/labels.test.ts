import { describe, expect, it } from 'vitest';
import { categoryVisibilities, memberRoles } from '../enums';
import { ROLE_COPY, ROLE_LABELS, ROLE_WELCOME, VISIBILITY_LABELS } from './labels';

describe('ROLE_WELCOME (053)', () => {
  it('has a sentence for every role', () => {
    for (const role of memberRoles) expect(ROLE_WELCOME[role]).toMatch(/^You can .+\.$/);
  });
});

describe('ROLE_LABELS / VISIBILITY_LABELS (D184, D185)', () => {
  it('labels every role; owner reads Co-owner', () => {
    for (const role of memberRoles) expect(ROLE_LABELS[role].label).toBeTruthy();
    expect(ROLE_LABELS.owner.label).toBe('Co-owner');
  });

  it('labels every visibility', () => {
    for (const v of categoryVisibilities) expect(VISIBILITY_LABELS[v].label).toBeTruthy();
    expect(VISIBILITY_LABELS.private.label).toBe('Admins only');
    expect(VISIBILITY_LABELS.shared.label).toBe('Members');
    expect(VISIBILITY_LABELS.public.label).toBe('Everyone');
  });
});

describe('ROLE_COPY (054)', () => {
  it('reuses the English constants', () => {
    expect(ROLE_COPY.en.labels).toBe(ROLE_LABELS);
    expect(ROLE_COPY.en.welcome).toBe(ROLE_WELCOME);
  });

  it('has Hebrew copy with a Hebrew letter for every role', () => {
    const { labels, welcome } = ROLE_COPY.he;
    for (const role of memberRoles) {
      for (const s of [labels[role].label, labels[role].description, welcome[role]]) {
        expect(s).toMatch(/\p{Script=Hebrew}/u);
      }
    }
  });
});
