import { describe, expect, it } from 'vitest';
import { ANALYTICS_BANNER, ANALYTICS_BANNER_COPY } from '@gobbit/shared/analytics';
import { CONSENT_CSS, consentBanner, consentOpenButton } from './consent-banner';

describe('consentBanner (D264, D281)', () => {
  const html = consentBanner().toString();

  it('is a closed, labelled dialog with both choices', () => {
    expect(html).toMatch(/^<dialog class="consent" data-consent-banner aria-label="[^"]+"/);
    expect(html).not.toMatch(/^<dialog[^>]*\sopen/);
    expect(html).toContain(`<h2>${ANALYTICS_BANNER.title}</h2>`);
    expect(html).toContain(`aria-label="${ANALYTICS_BANNER.label}"`);
    expect(html).toContain('data-consent-choice="allowed"');
    expect(html).toContain('data-consent-choice="declined"');
  });

  it('carries the current-choice templates hidden', () => {
    expect(html).toMatch(/<p class="muted" data-consent-current [^>]*hidden><\/p>/);
  });

  it('has no inline script or handler (CSP)', () => {
    expect(html).not.toMatch(/<script|\son[a-z]+=/i);
  });
});

describe('consentOpenButton', () => {
  it('is hidden until page.js reveals it', () => {
    expect(consentOpenButton().toString()).toBe(
      `<button type="button" class="consent-open" data-consent-open hidden>${ANALYTICS_BANNER.reopen}</button>`,
    );
  });
});

describe('CONSENT_CSS', () => {
  it('dims the page behind the dialog', () => {
    expect(CONSENT_CSS).toContain('.consent::backdrop');
  });

  it('gives both answers the same look (D281)', () => {
    expect(CONSENT_CSS).not.toContain('data-consent-choice');
  });
});

describe('consentBanner in Hebrew (054, D493, D500)', () => {
  const he = consentBanner('he').toString();

  it('English is the default and carries no language attributes', () => {
    expect(consentBanner('en').toString()).toBe(consentBanner().toString());
    expect(consentBanner().toString()).not.toMatch(/\sdata-lang=|\sdir=|\slang=/);
  });

  it('uses the Hebrew copy, framed right to left, with both choices', () => {
    const c = ANALYTICS_BANNER_COPY.he;
    expect(he).toMatch(/^<dialog class="consent" data-consent-banner/);
    expect(he).toContain('lang="he"');
    expect(he).toContain('dir="rtl"');
    expect(he).toContain(`<h2>${c.title}</h2>`);
    expect(he).toContain(`aria-label="${c.label}"`);
    expect(he).toContain(`>${c.allow}</button>`);
    expect(he).toContain(`>${c.decline}</button>`);
    expect(he).not.toContain(ANALYTICS_BANNER.title);
    expect(he).toContain('data-consent-choice="allowed"');
    expect(he).toContain('data-consent-choice="declined"');
  });

  it('carries the Hebrew current-choice templates and data-lang for the date', () => {
    const c = ANALYTICS_BANNER_COPY.he;
    expect(he).toContain(`data-allowed="${c.currentAllowed}"`);
    expect(he).toContain(`data-declined="${c.currentDeclined}"`);
    expect(he).toContain('data-lang="he"');
  });

  it('the reopen button is Hebrew too', () => {
    expect(consentOpenButton('he').toString()).toContain(
      `>${ANALYTICS_BANNER_COPY.he.reopen}</button>`,
    );
    expect(consentOpenButton().toString()).not.toContain('lang');
  });
});
