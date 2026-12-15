import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ContinueOnMain } from './ContinueOnMain';
import { CONTINUE_ON_MAIN_COPY } from './continue-on-main-copy';
import { setDeckHost } from './host';

describe('ContinueOnMain', () => {
  afterEach(() => setDeckHost(null));

  it('shows one message and one document link to the main site in the deck language', () => {
    setDeckHost({
      deckId: 'd',
      slug: 's',
      name: 'N',
      language: 'he',
      mainUrl: 'https://m.example',
    });
    const { container } = render(<ContinueOnMain mainUrl="https://m.example/settings" />);
    expect(screen.getByText(CONTINUE_ON_MAIN_COPY.he.message)).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://m.example/settings');
    expect(links[0]).toHaveTextContent(CONTINUE_ON_MAIN_COPY.he.continue);
    expect(container.querySelector('[dir="rtl"]')).not.toBeNull();
  });
});
