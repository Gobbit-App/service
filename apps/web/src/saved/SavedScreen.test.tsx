import { onlineManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedCard, SavedPage } from '@gobbit/shared/saved';
import { savedQuery } from '../api/saved';
import { renderWithClient, testQueryClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { SavedScreen } = await import('./SavedScreen');

const ID_1 = '00000000-0000-4000-8000-000000000001';
const ID_2 = '00000000-0000-4000-8000-000000000002';
const DECK_ID = '00000000-0000-4000-8000-00000000000d';
const HOST = 'https://cards.example.test';

const card = (o: Partial<SavedCard> = {}): SavedCard => ({
  itemId: ID_1,
  title: 'Plumber',
  type: 'link',
  labels: ['favorite', 'useful'],
  deck: { id: DECK_ID, slug: 'home', name: 'Home', language: 'en', domain: null },
  ...o,
});
const onDomain = card({
  deck: {
    id: DECK_ID,
    slug: 'club',
    name: 'Club',
    language: 'en',
    domain: { hostname: 'cards.example.test', status: 'active', url: HOST },
  },
});

const page = (data: SavedCard[], nextCursor: string | null = null): SavedPage => ({
  data,
  nextCursor,
});
const rows = () => screen.queryAllByRole('listitem');
const offline = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

/** Stubs the observer; the returned function puts the sentinel in view. */
function stubScroll(): () => void {
  let seen: IntersectionObserverCallback | undefined;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        seen = callback;
      }
      observe() {}
      disconnect() {
        seen = undefined;
      }
    },
  );
  return () => seen?.([{ isIntersecting: true } as IntersectionObserverEntry], null as never);
}

describe('SavedScreen (067 US1)', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    onlineManager.setOnline(true);
  });

  it('shows title, type, deck and labels, with title and deck name isolated', async () => {
    respond.mockResolvedValue(page([card()]));
    renderWithClient(<SavedScreen />);
    const link = await screen.findByRole('link');
    expect(link).toHaveTextContent(/Plumber.*Link · Home.*Favorite.*Useful/);
    expect(link).not.toHaveTextContent('Liked');
    expect(screen.getByText('Plumber').tagName).toBe('BDI');
    expect(screen.getByText('Home').tagName).toBe('BDI');
  });

  it('links to the card with a way back that keeps the label', async () => {
    respond.mockResolvedValue(page([card()]));
    const { navigate } = renderWithClient(<SavedScreen label="useful" />);
    const link = await screen.findByRole('link');
    const href = `/i/${ID_1}?back=${encodeURIComponent('/saved?label=useful')}`;
    expect(link).toHaveAttribute('href', href);
    fireEvent.click(link);
    expect(navigate).toHaveBeenCalledWith(href);
  });

  it('opens a card of a domain deck there through the hand-off', async () => {
    respond.mockImplementation((request) =>
      request === 'GET /me/saved'
        ? Promise.resolve(page([onDomain]))
        : new Promise<never>(() => {}),
    );
    const { navigate } = renderWithClient(<SavedScreen />);
    const link = await screen.findByRole('link');
    expect(link).toHaveAttribute('href', `${HOST}/i/${ID_1}`);

    // A modified click is left to the browser.
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(requests).not.toHaveBeenCalledWith('POST /decks/{id}/handoff', expect.anything());

    expect(fireEvent.click(link)).toBe(false);
    await waitFor(() =>
      expect(requests).toHaveBeenCalledWith('POST /decks/{id}/handoff', {
        params: { path: { id: DECK_ID } },
        body: { next: `/i/${ID_1}` },
      }),
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it('says how to fill an empty list', async () => {
    respond.mockResolvedValue(page([]));
    renderWithClient(<SavedScreen />);
    expect(await screen.findByText('Nothing saved yet')).toBeInTheDocument();
    expect(screen.getByText(/Favorite, Like or Useful/)).toBeInTheDocument();
  });

  it('shows loading, then a failure with a retry', async () => {
    respond.mockRejectedValue(new Error('boom'));
    renderWithClient(<SavedScreen />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load Saved.");
    respond.mockResolvedValue(page([card()]));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Plumber')).toBeInTheDocument();
  });

  it('loads the next part, keeping rows and the button when that fails', async () => {
    respond.mockResolvedValueOnce(page([card()], 'c1')).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<SavedScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load more.");
    expect(rows()).toHaveLength(1);
    expect(screen.queryByText('Showing the last known list')).not.toBeInTheDocument();

    respond.mockResolvedValueOnce(page([card({ itemId: ID_2, title: 'Electrician' })]));
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Electrician')).toBeInTheDocument();
    expect(rows()).toHaveLength(2);
    expect(requests).toHaveBeenLastCalledWith(
      'GET /me/saved',
      expect.objectContaining({ params: { query: { cursor: 'c1', limit: 50 } } }),
    );
  });

  it('keeps the rows and offers a retry when the refresh fails', async () => {
    respond.mockRejectedValue(new Error('boom'));
    const queryClient = testQueryClient();
    queryClient.setQueryData(savedQuery().queryKey, {
      pages: [page([card()])],
      pageParams: [null],
    });
    renderWithClient(<SavedScreen />, { queryClient });
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't update the list.");
    expect(rows()).toHaveLength(1);
    respond.mockResolvedValue(page([card({ title: 'Plumber, new' })]));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Plumber, new')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('shows the last list offline, with a note', async () => {
    offline();
    respond.mockRejectedValue(new TypeError('Failed to fetch'));
    const queryClient = testQueryClient();
    queryClient.setQueryData(savedQuery().queryKey, {
      pages: [page([card()])],
      pageParams: [null],
    });
    renderWithClient(<SavedScreen />, { queryClient });
    expect(await screen.findByText('Showing the last known list')).toBeInTheDocument();
    expect(screen.getByText('Plumber')).toBeInTheDocument();
  });

  it('says it needs a connection when nothing was ever loaded', async () => {
    offline();
    respond.mockRejectedValue(new TypeError('Failed to fetch'));
    renderWithClient(<SavedScreen />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "You're offline. Saved needs a connection the first time.",
    );
  });

  it('asks again on reopening, even within the stale time, and drops a missing row', async () => {
    respond.mockResolvedValue(
      page([card(), card({ itemId: ID_2, title: 'Electrician', labels: ['like'] })]),
    );
    const queryClient = testQueryClient();
    queryClient.setDefaultOptions({ queries: { staleTime: 60_000, retry: false } });
    renderWithClient(<SavedScreen />, { queryClient });
    expect(await screen.findByText('Electrician')).toBeInTheDocument();
    cleanup();

    respond.mockResolvedValue(page([card()]));
    renderWithClient(<SavedScreen />, { queryClient });
    await waitFor(() => expect(screen.queryByText('Electrician')).not.toBeInTheDocument());
    expect(screen.getByText('Plumber')).toBeInTheDocument();
  });

  it('loads more on scroll, and stops after a failure until asked', async () => {
    const scroll = stubScroll();
    respond.mockResolvedValueOnce(page([card()], 'c1')).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<SavedScreen />);
    await screen.findByText('Plumber');
    act(() => scroll());
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load more.");
    act(() => scroll());
    expect(requests).toHaveBeenCalledTimes(2);
  });

  it('does not let a next page cancel a refresh waiting for a connection', async () => {
    const scroll = stubScroll();
    respond.mockResolvedValue(page([card()]));
    const queryClient = testQueryClient();
    queryClient.setQueryData(savedQuery().queryKey, {
      pages: [page([card()], 'c1')],
      pageParams: [null],
    });
    onlineManager.setOnline(false);
    renderWithClient(<SavedScreen />, { queryClient });
    expect(await screen.findByRole('button', { name: 'Load more' })).toBeDisabled();
    act(() => scroll());
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(requests).toHaveBeenCalled());
    expect(requests.mock.calls[0]![1]).toMatchObject({ params: { query: { cursor: undefined } } });
  });
});
