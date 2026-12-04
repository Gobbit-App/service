// Component under test (OwnDeckNote.tsx, T024), props chosen here:
//   <OwnDeckNote deck={DeckDetail} userId={string} contentRef={RefObject<HTMLElement | null>} />
//     deck.language gives copy + lang/dir; contentRef is the deck content below the note, whose first
//     focusable element gets focus when the note closes (FR-012).
//   useOwnDeckNoteRetry(userId): re-sends a pending done for that user on mount and on `online`.
// API helper (api/own-deck-note.ts, T022): markOwnDeckNoteDone(action) -> PUT /me/own-deck-note { action }.
// "Open my deck" navigates with { to: '/d/$slug', params: { slug: 'me' } }.
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeckDetail } from '@gobbit/shared';
import { ApiError } from '../api/api-error';
import { queryKeys } from '../api/query-keys';
import { makeDeck } from '../test/fixtures';
import { renderWithClient, testQueryClient } from '../test/render';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { OwnDeckNote, useOwnDeckNoteRetry } = await import('./OwnDeckNote');
const { OWN_DECK_NOTE_COPY } = await import('./own-deck-note-copy');
const { readOwnDeckNoteDone, writeOwnDeckNoteDone, OWN_DECK_NOTE_DONE_KEY } =
  await import('./own-deck-note-store');

const PUT = 'PUT /me/own-deck-note';
const putCalls = () => requests.mock.calls.filter(([request]) => request === PUT);
const note = { welcomeClosedAt: '2026-12-01T18:04:11.000Z' };

const makeDetail = (overrides: Partial<DeckDetail> = {}): DeckDetail =>
  ({
    ...makeDeck({ id: 'd1', slug: 'family', name: 'Family', role: 'reader' }),
    welcome: null,
    ownDeckNote: note,
    ...overrides,
  }) as DeckDetail;

function setup(deck = makeDetail(), userId = 'u1') {
  const queryClient = testQueryClient();
  queryClient.setQueryData(queryKeys.deck('family'), deck);
  queryClient.setQueryData(queryKeys.deck('trip'), makeDetail({ slug: 'trip' }));
  const contentRef = createRef<HTMLDivElement>();
  renderWithClient(
    <>
      <OwnDeckNote deck={deck} userId={userId} contentRef={contentRef} />
      <div ref={contentRef}>
        <span>not focusable</span>
        <a href="#first">First card</a>
      </div>
    </>,
    { queryClient },
  );
  return { queryClient };
}

beforeEach(() => {
  localStorage.clear();
  navigate.mockReset();
  respond.mockReset();
  requests.mockReset();
  respond.mockResolvedValue(undefined);
});

describe('OwnDeckNote (057)', () => {
  it('shows the English copy in a labelled region', () => {
    setup();
    const region = screen.getByRole('region', { name: OWN_DECK_NOTE_COPY.en.label });
    expect(region).toHaveTextContent(OWN_DECK_NOTE_COPY.en.message);
  });

  it('reads the Hebrew copy with lang="he" dir="rtl" on the region (FR-005, FR-007)', () => {
    setup(makeDetail({ language: 'he' }));
    const region = screen.getByRole('region', { name: OWN_DECK_NOTE_COPY.he.label });
    expect(region).toHaveAttribute('lang', 'he');
    expect(region).toHaveAttribute('dir', 'rtl');
    expect(region).toHaveTextContent(OWN_DECK_NOTE_COPY.he.message);
    expect(screen.getByRole('button', { name: OWN_DECK_NOTE_COPY.he.open })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: OWN_DECK_NOTE_COPY.he.close })).toBeInTheDocument();
  });

  it('has both actions as buttons in Tab order (FR-012)', () => {
    setup();
    const open = screen.getByRole('button', { name: 'Open my deck' });
    const close = screen.getByRole('button', { name: 'Got it' });
    expect(open.tabIndex).toBeGreaterThanOrEqual(0);
    expect(close.tabIndex).toBeGreaterThanOrEqual(0);
    expect(open.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    ['Got it', 'dismissed'],
    ['Open my deck', 'opened'],
  ] as const)(
    '%s hides the note everywhere, keeps it pending and sends %s',
    async (name, action) => {
      const { queryClient } = setup();
      fireEvent.click(screen.getByRole('button', { name }));

      for (const slug of ['family', 'trip']) {
        expect(queryClient.getQueryData<DeckDetail>(queryKeys.deck(slug))?.ownDeckNote).toBeNull();
      }
      expect(readOwnDeckNoteDone('u1')).toBe(action);
      await waitFor(() => expect(putCalls()).toHaveLength(1));
      expect(putCalls()[0]?.[1]).toMatchObject({ body: { action } });
    },
  );

  it('moves focus to the first focusable element of the deck content on close, not body', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.getByRole('link', { name: 'First card' })).toHaveFocus();
    expect(document.body).not.toHaveFocus();
  });

  it('"Open my deck" goes to /d/me even when the PUT fails (FR-006)', async () => {
    respond.mockRejectedValue(new TypeError('Failed to fetch'));
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Open my deck' }));
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(
        expect.objectContaining({ to: '/d/$slug', params: { slug: 'me' } }),
      ),
    );
    expect(readOwnDeckNoteDone('u1')).toBe('opened');
  });
});

describe('the pending entry (FR-013, D538)', () => {
  const closeNote = async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(putCalls()).toHaveLength(1));
    await act(async () => {}); // a failed send registers its online retry
  };

  it.each([
    ['204', undefined],
    ['400', new ApiError(400, null)],
  ])('drops it on %s', async (_label, outcome) => {
    if (outcome) respond.mockRejectedValue(outcome);
    await closeNote();
    await waitFor(() => expect(readOwnDeckNoteDone('u1')).toBeNull());
  });

  it.each([
    ['401', new ApiError(401, null)],
    ['a network error', new TypeError('Failed to fetch')],
  ])('keeps it on %s', async (_label, outcome) => {
    respond.mockRejectedValue(outcome);
    await closeNote();
    expect(readOwnDeckNoteDone('u1')).toBe('dismissed');
  });

  it('re-sends it on the online event and drops it on 204', async () => {
    respond.mockRejectedValue(new TypeError('Failed to fetch'));
    await closeNote();
    respond.mockResolvedValue(undefined);
    act(() => void window.dispatchEvent(new Event('online')));
    // earlier tests leave their own once-listeners on window, so count "again", not exactly one more
    await waitFor(() => expect(putCalls().length).toBeGreaterThan(1));
    await waitFor(() => expect(readOwnDeckNoteDone('u1')).toBeNull());
  });

  function Retry({ userId }: { userId: string }) {
    useOwnDeckNoteRetry(userId);
    return null;
  }

  it('never sends an entry that belongs to another user', async () => {
    writeOwnDeckNoteDone('someone-else', 'opened');
    renderWithClient(<Retry userId="u1" />);
    act(() => void window.dispatchEvent(new Event('online')));
    await new Promise((r) => setTimeout(r, 20));
    expect(putCalls()).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem(OWN_DECK_NOTE_DONE_KEY) ?? 'null')).toMatchObject({
      userId: 'someone-else',
    });
  });

  it('re-sends this user entry on mount', async () => {
    writeOwnDeckNoteDone('u1', 'opened');
    renderWithClient(<Retry userId="u1" />);
    await waitFor(() => expect(putCalls()).toHaveLength(1));
    expect(putCalls()[0]?.[1]).toMatchObject({ body: { action: 'opened' } });
  });
});
