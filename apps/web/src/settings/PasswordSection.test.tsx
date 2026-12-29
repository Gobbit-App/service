import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { setDeckHost } from '../app/host';
import { renderWithClient, testQueryClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { PasswordSection } = await import('./PasswordSection');

const setup = (email: string | undefined = 'ada@example.test') =>
  renderWithClient(<PasswordSection email={email} />, { queryClient: testQueryClient() });

const send = async () =>
  fireEvent.click(await screen.findByRole('button', { name: 'Send password link' }));

beforeEach(() => {
  respond.mockReset();
  requests.mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
  setDeckHost(null);
});

describe('PasswordSection (065)', () => {
  it("mails a password link to the member's own address, back to Settings", async () => {
    respond.mockResolvedValueOnce({ ok: true });
    setup();
    await send();
    expect(await screen.findByRole('status')).toHaveTextContent(
      'A link to set your password is on its way to ada@example.test.',
    );
    expect(requests).toHaveBeenCalledWith('POST /auth/magic-link', {
      body: { email: 'ada@example.test', setPassword: true, next: '/settings/profile' },
    });
  });

  it('does not say whether a password exists (FR-010)', async () => {
    setup();
    expect(await screen.findByRole('region', { name: 'Password' })).not.toHaveTextContent(
      /you (have|don’t have)|change your|reset|no password/i,
    );
  });

  it('says to wait when the link requests are paused', async () => {
    respond.mockRejectedValueOnce(new ApiError(429, null));
    setup();
    await send();
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests.');
  });

  it('is off and says why when offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    setup();
    const button = await screen.findByRole('button', { name: 'Send password link' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button.getAttribute('data-tip')).toContain('You’re offline');
    fireEvent.click(button);
    expect(requests).not.toHaveBeenCalled();
  });

  it('says the link could not be sent when the request fails', async () => {
    respond.mockRejectedValueOnce(new TypeError('failed to fetch'));
    setup();
    await send();
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't send the link.");
  });

  it('is absent on a deck host', () => {
    setDeckHost({
      deckId: 'd',
      slug: 'family',
      name: 'Family',
      language: 'en',
      mainUrl: 'https://m.example',
    });
    const { container } = setup();
    expect(container).toBeEmptyDOMElement();
  });

  it('is absent until the own address is known', () => {
    const { container } = renderWithClient(<PasswordSection email={undefined} />, {
      queryClient: testQueryClient(),
    });
    expect(container).toBeEmptyDOMElement();
  });
});
