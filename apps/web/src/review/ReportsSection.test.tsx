import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportsList } from '@gobbit/shared/reports';
import { queryKeys } from '../api/query-keys';
import { renderWithClient, testQueryClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond: unwrap, requests } = await import('../test/api-mock');
const { ReportsSection } = await import('./ReportsSection');

const MARKUP = '<a href="https://example.test">click</a> <b>now</b>';

const list = (truncated = false): ReportsList => ({
  data: [
    {
      item: { id: 'c1', title: 'Pharmacy', type: 'text', href: '/i/c1' },
      latestAt: '2026-01-02T00:00:00.000Z',
      reports: [
        {
          id: 'r1',
          reason: 'wrong',
          note: MARKUP,
          createdAt: '2026-01-02T00:00:00.000Z',
          reporter: { kind: 'member', name: 'Dana' },
        },
        {
          id: 'r2',
          reason: 'broken_link',
          note: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          reporter: { kind: 'visitor' },
        },
        {
          id: 'r3',
          reason: 'inappropriate',
          note: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          reporter: { kind: 'former_member' },
        },
      ],
    },
  ],
  truncated,
});

const answer = (value: ReportsList) =>
  unwrap.mockImplementation((request) =>
    request === 'GET /decks/{id}/reports' ? Promise.resolve(value) : new Promise(() => undefined),
  );

describe('ReportsSection', () => {
  beforeEach(() => {
    unwrap.mockReset();
    requests.mockClear();
  });
  afterEach(() => vi.restoreAllMocks());

  it('writes report ages in the device locale (D591)', async () => {
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      () => ({ resolvedOptions: () => ({ locale: 'he-IL' }) }) as Intl.DateTimeFormat,
    );
    answer(list());
    renderWithClient(<ReportsSection deckSlug="family" />);
    expect(await screen.findByText('Dana')).toBeInTheDocument();
    expect(screen.getByText('Dana').parentElement).toHaveTextContent(/[\u0590-\u05FF]/);
  });

  it('lists each card once with reasons, reporters and an Open card link', async () => {
    answer(list());
    renderWithClient(<ReportsSection deckSlug="family" />);

    expect(await screen.findByRole('heading', { name: 'Pharmacy' })).toBeInTheDocument();
    expect(screen.getByText('3 open reports')).toBeInTheDocument();
    expect(screen.getByText('Wrong or outdated')).toBeInTheDocument();
    expect(screen.getByText('Dana').tagName).toBe('BDI');
    expect(screen.getByText('Visitor')).toBeInTheDocument();
    expect(screen.getByText('Former member')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Reports · 1' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open card: Pharmacy' })).toHaveAttribute(
      'href',
      '/i/c1',
    );
  });

  it('renders markup in a note as literal text, with no link (FR-005)', async () => {
    answer(list());
    const { container } = renderWithClient(<ReportsSection deckSlug="family" />);

    const note = await screen.findByText(MARKUP);
    expect(note).toHaveAttribute('dir', 'auto');
    expect(note.children).toHaveLength(0);
    expect(container.querySelector('a[href="https://example.test"]')).toBeNull();
  });

  it('renders nothing when no card has an open report', async () => {
    answer({ data: [], truncated: false });
    const { container } = renderWithClient(<ReportsSection deckSlug="family" />);
    await waitFor(() => expect(unwrap).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve));
    expect(container).toBeEmptyDOMElement();
  });

  it('says when the list is truncated', async () => {
    answer(list(true));
    const queryClient = testQueryClient();
    queryClient.setQueryData(queryKeys.reviewCount('family'), { count: 0, reports: 140 });
    renderWithClient(<ReportsSection deckSlug="family" />, { queryClient });
    expect(await screen.findByRole('heading', { name: 'Reports · 140' })).toBeInTheDocument();
    expect(await screen.findByText(/more are waiting/i)).toBeInTheDocument();
  });

  it('closes a card’s reports and refetches the list and the count', async () => {
    answer(list());
    const queryClient = testQueryClient();
    queryClient.setQueryDefaults(queryKeys.reviewCount('family'), { staleTime: Infinity });
    queryClient.setQueryData(queryKeys.reviewCount('family'), { count: 0, reports: 1 });
    renderWithClient(<ReportsSection deckSlug="family" />, { queryClient });

    unwrap.mockImplementation((request) =>
      Promise.resolve(
        request === 'GET /decks/{id}/reports' ? { data: [], truncated: false } : { closed: 3 },
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Dismissed: Pharmacy' }));

    await waitFor(() => expect(screen.queryByText('Pharmacy')).not.toBeInTheDocument());
    const call = requests.mock.calls.find(([r]) => r === 'POST /items/{id}/reports/close');
    expect(call?.[1]).toMatchObject({
      params: { path: { id: 'c1' } },
      body: { outcome: 'dismissed' },
    });
    await waitFor(() =>
      expect(requests.mock.calls.some(([r]) => r === 'GET /decks/{id}/review/count')).toBe(true),
    );
  });

  it('disables Fixed and Dismissed offline', async () => {
    answer(list());
    renderWithClient(<ReportsSection deckSlug="family" />);
    await screen.findByRole('heading', { name: 'Pharmacy' });

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent(window, new Event('offline'));

    for (const name of ['Fixed: Pharmacy', 'Dismissed: Pharmacy']) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(button);
    }
    expect(requests.mock.calls.some(([r]) => r === 'POST /items/{id}/reports/close')).toBe(false);
  });
});
