import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInRouter } from '../test/render-in-router';
import { setDeckHost } from '../app/host';
import { Route } from './auth.error';

function renderReason(reason: string) {
  vi.spyOn(Route, 'useSearch').mockReturnValue({ reason } as never);
  const Page = Route.options.component as () => React.ReactElement;
  return renderInRouter(<Page />);
}

describe('auth error route', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setDeckHost(null);
  });

  it.each(['closed', 'invite_gone'])('should offer the waitlist for "%s"', async (reason) => {
    await renderReason(reason);
    expect(screen.getByRole('link', { name: 'Join the waitlist' }).getAttribute('href')).toBe(
      '/welcome',
    );
  });

  it('should not offer the waitlist for "expired"', async () => {
    await renderReason('expired');
    expect(screen.queryByRole('link', { name: 'Join the waitlist' })).toBeNull();
  });

  it.each(['google_cancelled', 'google_failed', 'google_unverified', 'google_off', 'waitlisted'])(
    'should render a message and the way back to sign in for "%s" (058)',
    async (reason) => {
      await renderReason(reason);
      expect(screen.getByRole('alert').textContent).not.toContain('Something went wrong');
      const back = screen.getByRole('link', { name: /try again|back to sign in/i });
      expect(back.getAttribute('href')).toBe('/sign-in');
    },
  );

  it('should still fall back for an unknown reason', async () => {
    await renderReason('unknown');
    expect(screen.getByRole('alert').textContent).toContain('Sign-in failed');
  });

  it('shows the deck-language not_member screen on a deck host and keeps sign-in one click away', async () => {
    setDeckHost({
      deckId: 'd1',
      slug: 'family',
      name: 'Family',
      language: 'he',
      mainUrl: 'https://gobbit.app',
    });
    await renderReason('not_member');
    expect(screen.getByRole('alert').textContent).toContain('אינכם חברים');
    expect(screen.getByRole('link', { name: 'נסו שוב' }).getAttribute('href')).toBe('/sign-in');
  });

  it('names the wrong address for wrong_host', async () => {
    await renderReason('wrong_host');
    expect(screen.getByRole('alert').textContent).toContain('different address');
  });
});
