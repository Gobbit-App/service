import { describe, expect, it } from 'vitest';
import { frameOf, LANGUAGES } from './i18n';

describe('frameOf', () => {
  it('maps every language', () => {
    expect(LANGUAGES.map((l) => frameOf(l).lang)).toEqual(['en', 'he']);
    expect(frameOf('he')).toEqual({ lang: 'he', dir: 'rtl', locale: 'he_IL', dateLocale: 'he-IL' });
    expect(frameOf('en').dir).toBe('ltr');
  });
});
