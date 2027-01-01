import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { setDeckHost } from '../app/host';
import { renderWithClient } from '../test/render';
import { SecondStepSection } from './SecondStepSection';

afterEach(() => setDeckHost(null));

describe('SecondStepSection (072)', () => {
  it('links to the second step settings', async () => {
    renderWithClient(<SecondStepSection />);
    expect(await screen.findByRole('link', { name: 'Second step' })).toHaveAttribute(
      'href',
      '/settings/second-step',
    );
  });

  it('is absent on a deck host', () => {
    setDeckHost({
      deckId: 'd',
      slug: 'family',
      name: 'Family',
      language: 'en',
      mainUrl: 'https://m.example',
    });
    const { container } = renderWithClient(<SecondStepSection />);
    expect(container).toBeEmptyDOMElement();
  });
});
