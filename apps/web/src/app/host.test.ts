import { afterEach, describe, expect, it } from 'vitest';
import { hostHref, hostRewrite, mainUrl, setDeckHost } from './host';

const host = {
  deckId: '00000000-0000-4000-8000-000000000001',
  slug: 'family',
  name: 'Family',
  language: 'en' as const,
  mainUrl: 'https://gobbit.app/',
};
const run = (fn: typeof hostRewrite.input, path: string) => {
  const out = fn!({ url: new URL(`https://family.example${path}`) });
  return out ? `${new URL(out).pathname}${new URL(out).search}` : undefined;
};

describe('deck host rewrite (D605)', () => {
  afterEach(() => setDeckHost(null));

  it('reads /x as /d/<slug>/x and writes it back', () => {
    setDeckHost(host);
    expect(run(hostRewrite.input, '/')).toBe('/d/family');
    expect(run(hostRewrite.input, '/c/food?q=1')).toBe('/d/family/c/food?q=1');
    expect(run(hostRewrite.output, '/d/family/c/food')).toBe('/c/food');
    expect(run(hostRewrite.output, '/d/family')).toBe('/');
  });

  it('passes /i and /sign-in through', () => {
    setDeckHost(host);
    expect(run(hostRewrite.input, '/i/abc')).toBeUndefined();
    expect(run(hostRewrite.input, '/sign-in')).toBeUndefined();
    expect(run(hostRewrite.output, '/i/abc')).toBeUndefined();
  });

  it('serves /saved on the deck host itself', () => {
    setDeckHost(host);
    expect(run(hostRewrite.input, '/saved?label=like')).toBeUndefined();
    expect(run(hostRewrite.output, '/saved')).toBeUndefined();
    expect(hostHref('/saved?label=like')).toEqual({ href: '/saved?label=like', document: false });
  });

  it('keeps notifications and the deck root on the deck host', () => {
    setDeckHost(host);
    expect(run(hostRewrite.input, '/notifications')).toBeUndefined();
    expect(hostHref('/notifications')).toEqual({ href: '/notifications', document: false });
    expect(hostHref('/?all=true')).toEqual({ href: '/', document: false });
    expect(hostHref('/')).toEqual({ href: '/', document: false });
  });

  it('sends account destinations to the main site as document links', () => {
    setDeckHost(host);
    expect(hostHref('/settings')).toEqual({ href: 'https://gobbit.app/settings', document: true });
    expect(hostHref('/d/other/browse')).toEqual({
      href: 'https://gobbit.app/d/other/browse',
      document: true,
    });
    expect(hostHref('/d/family/c/food')).toEqual({ href: '/c/food', document: false });
    expect(hostHref('/i/abc')).toEqual({ href: '/i/abc', document: false });
    expect(mainUrl('/settings')).toBe('https://gobbit.app/settings');
  });

  it('changes nothing without a host', () => {
    expect(run(hostRewrite.input, '/c/food')).toBeUndefined();
    expect(run(hostRewrite.output, '/d/family/c/food')).toBeUndefined();
    expect(hostHref('/settings')).toEqual({ href: '/settings', document: false });
    expect(mainUrl('/settings')).toBe('/settings');
  });
});

describe('deck host title (D610)', () => {
  it('sets document.title to the deck name', () => {
    setDeckHost({ ...host, name: 'Family Recipes' });
    expect(document.title).toBe('Family Recipes');
    setDeckHost(null);
  });
});
