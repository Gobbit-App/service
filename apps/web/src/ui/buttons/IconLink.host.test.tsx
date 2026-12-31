import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { setDeckHost } from '../../app/host';
import { IconLink } from './IconLink';

describe('IconLink on a deck host', () => {
  afterEach(() => setDeckHost(null));

  it('sends account pages to the main site and keeps the root on the host', () => {
    setDeckHost({
      deckId: 'd1',
      slug: 'family',
      name: 'Family',
      language: 'en',
      mainUrl: 'https://main.example',
    });
    render(
      <>
        <IconLink href="/settings" icon="settings" label="Settings" />
        <IconLink href="/?all=true" icon="back" label="Back" />
      </>,
    );
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      'https://main.example/settings',
    );
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/');
  });
});
