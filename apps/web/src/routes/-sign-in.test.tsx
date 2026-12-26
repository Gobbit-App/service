import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setDeckHost } from '../app/host';
import { renderInRouter } from '../test/render-in-router';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { mockConfig, requests } = await import('../test/api-mock');
const { Route } = await import('./sign-in');

async function renderSignIn(search: { next?: string }) {
  vi.spyOn(Route, 'useSearch').mockReturnValue(search as never);
  const Page = Route.options.component as () => React.ReactElement;
  await renderInRouter(<Page />);
}

describe('sign-in route Google link', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    mockConfig.google = false;
  });

  it('is hidden when Google is off', async () => {
    await renderSignIn({});
    expect(screen.queryByRole('link', { name: 'Continue with Google' })).toBeNull();
  });

  it('carries the encoded next param when Google is on', async () => {
    mockConfig.google = true;
    await renderSignIn({ next: '/d/a?x=1&y=2' });
    expect(await screen.findByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
      'href',
      '/api/auth/google/start?next=%2Fd%2Fa%3Fx%3D1%26y%3D2',
    );
  });
});

describe('sign-in route on a deck host (062)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setDeckHost(null);
  });

  it('says "Sign in to <deck>" in the deck language, not a bare name', async () => {
    setDeckHost({
      deckId: 'd',
      slug: 's',
      name: 'המשפחה שלנו',
      language: 'he',
      mainUrl: 'https://m.example',
    });
    await renderSignIn({});
    const lead = await screen.findByText('המשפחה שלנו');
    expect(lead.parentElement).toHaveTextContent('כניסה אל המשפחה שלנו');
    expect(screen.getByRole('link', { name: 'הודעת פרטיות' })).toHaveAttribute(
      'href',
      'https://m.example/privacy',
    );
  });
});

describe('sign-in route password link (065)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks for a password link that keeps next', async () => {
    vi.spyOn(Route, 'useRouteContext').mockReturnValue({ forgetDevice: async () => {} } as never);
    await renderSignIn({ next: '/settings' });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Use a password' }));
    await user.click(await screen.findByRole('button', { name: 'Set or reset password' }));
    await user.type(await screen.findByLabelText('Email'), 'ada@example.test');
    await user.click(await screen.findByRole('button', { name: 'Send password link' }));

    expect(requests).toHaveBeenCalledWith('POST /auth/magic-link', {
      body: { email: 'ada@example.test', next: '/settings', setPassword: true },
    });
  });
});
