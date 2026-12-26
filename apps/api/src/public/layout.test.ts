import { describe, expect, it } from 'vitest';
import { layout, type PageHead } from './layout';
import { h } from './html';

const head: PageHead = {
  title: 't',
  description: 'd',
  ogType: 'website',
  robots: 'index',
  locale: 'en_US',
  lang: 'en',
  dir: 'ltr',
};
const main = h`<p>x</p>`;

describe('layout white-label footer (D610, FR-019)', () => {
  it('has no footer on the main site', () => {
    expect(layout(head, main)).not.toContain('class="powered"');
  });

  it('links the main site, privacy and take-down on a deck host, in English', () => {
    const html = layout({ ...head, mainUrl: 'https://gobbit.example.test' }, main);
    expect(html).toContain('<a href="https://gobbit.example.test/">Powered by Gobbit</a>');
    expect(html).toContain('href="https://gobbit.example.test/privacy">Privacy</a>');
    expect(html).toContain(
      'href="https://gobbit.example.test/privacy#take-down">Take-down requests</a>',
    );
  });

  it('is Hebrew for a Hebrew deck', () => {
    const html = layout({ ...head, language: 'he', mainUrl: 'https://m.test' }, main);
    expect(html).toContain('מופעל על ידי Gobbit');
    expect(html).toContain('פרטיות');
    expect(html).toContain('בקשות הסרה');
  });

  it('never takes the link from anything but mainUrl', () => {
    expect(layout({ ...head, mainUrl: 'https://m.test' }, main)).not.toContain('evil');
  });
});
