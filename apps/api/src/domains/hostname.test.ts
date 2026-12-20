import { describe, expect, it } from 'vitest';
import { validateHostname } from './hostname';

const MAIN = 'gobbit.example';
const reason = (input: string) => {
  const r = validateHostname(input, MAIN);
  return r.ok ? 'ok' : r.reason;
};

describe('validateHostname', () => {
  it('accepts a subdomain, also under a multi-label public suffix', () => {
    expect(validateHostname('info.ourcommunity.org', MAIN)).toEqual({
      ok: true,
      hostname: 'info.ourcommunity.org',
    });
    expect(reason('info.ourcommunity.co.uk')).toBe('ok');
  });

  it('refuses apexes using public suffixes', () => {
    expect(reason('ourcommunity.org')).toBe('apex');
    expect(reason('ourcommunity.co.uk')).toBe('apex');
  });

  it('refuses the main host and anything under it', () => {
    expect(reason('gobbit.example')).toBe('main_domain');
    expect(reason('x.gobbit.example')).toBe('main_domain');
    expect(reason('app.gobbit.example.evil.test')).toBe('ok');
  });

  it('refuses IP literals and non-LDH labels', () => {
    for (const bad of [
      '10.0.0.1',
      '[::1]',
      'ex_ample.foo.org',
      '-a.foo.org',
      'a-.foo.org',
      'ünï.foo.org',
      'a..foo.org',
      'localhost',
      'a b.foo.org',
      'a.foo.org:8080',
      '',
    ]) {
      expect(reason(bad), bad).toBe('invalid_hostname');
    }
  });

  it('refuses more than 253 characters or a 64-character label', () => {
    expect(reason(`${'a'.repeat(64)}.foo.org`)).toBe('invalid_hostname');
    const long = `${Array(5).fill('a'.repeat(60)).join('.')}.foo.org`;
    expect(reason(long)).toBe('invalid_hostname');
  });

  it('normalises to lowercase without a trailing dot', () => {
    expect(validateHostname('  Info.OurCommunity.org. ', MAIN)).toEqual({
      ok: true,
      hostname: 'info.ourcommunity.org',
    });
  });
});
