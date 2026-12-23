import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDeck, makeItem } from '../test/fixtures';
import { renderWithClient } from '../test/render';
import { currentToast, dismissToast } from '../ui/toast-store';

const GET = vi.fn();
const PUT = vi.fn();
const DELETE = vi.fn();
vi.mock('../api/client', () => ({
  api: { GET, PUT, DELETE },
  unwrap: async (request: Promise<{ data?: unknown }>) => (await request).data,
}));
const { default: ReportSheet } = await import('./ReportSheet');
const { CardActionBar } = await import('./CardActionBar');
const { REPORT_COPY } = await import('./report-copy');

const copy = REPORT_COPY.en;
const item = makeItem({ id: 'i1' });
const open = {
  id: 'r1',
  reason: 'broken_link',
  note: 'It 404s',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const ok = (data: unknown, status = 200) => ({ data, response: new Response(null, { status }) });
const answer = (report: unknown) => GET.mockResolvedValue(ok({ report }));
const onClose = vi.fn();

const renderSheet = () =>
  renderWithClient(<ReportSheet item={item} language="en" onClose={onClose} />);
const button = (name: string) => screen.getByRole('button', { name });
const note = () => screen.getByRole('textbox');
const blocked = (name: string) => button(name).getAttribute('aria-disabled') === 'true';

beforeEach(() => {
  GET.mockReset();
  PUT.mockReset().mockResolvedValue(ok({ report: open }, 201));
  DELETE.mockReset().mockResolvedValue(ok(undefined, 204));
  onClose.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  const toast = currentToast();
  if (toast) dismissToast(toast.id);
});

describe('ReportSheet (064)', () => {
  it('sends a new report; Withdraw is not offered without an open one', async () => {
    answer(null);
    renderSheet();
    await screen.findByRole('radio', { name: 'Wrong or outdated' });
    expect(screen.queryByRole('button', { name: 'Withdraw' })).not.toBeInTheDocument();
    expect(screen.getByText(copy.privacy)).toBeInTheDocument();
    const preselected = screen.getByRole('radio', { name: 'Wrong or outdated' });
    expect(preselected).toBeChecked();
    expect(preselected).toHaveFocus();
    expect(blocked('Send')).toBe(false);
    fireEvent.click(button('Send'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(PUT).toHaveBeenCalledWith('/items/{id}/report', {
      params: { path: { id: 'i1' } },
      body: { reason: 'wrong', note: null },
    });
    expect(currentToast()?.message).toBe(copy.sent);
  });

  it('needs a note for "other" before Send is enabled', async () => {
    answer(null);
    renderSheet();
    fireEvent.click(await screen.findByRole('radio', { name: 'Other' }));
    expect(blocked('Send')).toBe(true);
    fireEvent.change(note(), { target: { value: '   ' } });
    expect(blocked('Send')).toBe(true);
    fireEvent.change(note(), { target: { value: 'why' } });
    expect(blocked('Send')).toBe(false);
  });

  it('counts code points and blocks Send past 500, without cutting the note', async () => {
    answer(null);
    renderSheet();
    await screen.findByRole('radio', { name: 'Wrong or outdated' });
    fireEvent.change(note(), { target: { value: '😀'.repeat(500) } });
    expect(screen.getByText('500/500')).toBeInTheDocument();
    expect(button('Send')).toBeEnabled();
    fireEvent.change(note(), { target: { value: '😀'.repeat(501) } });
    expect(screen.getByText('501/500')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(copy.noteTooLong(500));
    expect(button('Send')).toBeDisabled();
    expect(note()).toHaveValue('😀'.repeat(501));
  });

  it('prefills the open report and can withdraw it', async () => {
    answer(open);
    renderSheet();
    expect(await screen.findByRole('radio', { name: 'Broken link' })).toBeChecked();
    expect(note()).toHaveValue('It 404s');
    expect(screen.getByRole('radio', { name: 'Broken link' })).toHaveFocus();
    expect(button('Update')).toBeInTheDocument();
    fireEvent.click(button('Withdraw'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(DELETE).toHaveBeenCalledWith('/items/{id}/report', { params: { path: { id: 'i1' } } });
    expect(currentToast()?.message).toBe(copy.withdrawn);
  });

  it('says the report could not be loaded', async () => {
    GET.mockRejectedValue(new TypeError('offline'));
    renderSheet();
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.loadFailed);
  });

  it('says when the member can report again', async () => {
    answer(null);
    PUT.mockResolvedValue({
      error: { type: '/problems/report-limit' },
      response: new Response(null, { status: 429, headers: { 'Retry-After': '7000' } }),
    });
    renderSheet();
    fireEvent.click(await screen.findByRole('radio', { name: 'Broken link' }));
    fireEvent.click(button('Send'));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.limit(2));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('CardActionBar report action (064)', () => {
  const deck = makeDeck();
  const bar = (props: Partial<Parameters<typeof CardActionBar>[0]> = {}) =>
    renderWithClient(
      <CardActionBar item={item} deckSlug="family" role="reader" deck={deck} {...props} />,
    );
  const action = () => {
    const more = screen.queryByRole('button', { name: 'More actions' });
    if (more) fireEvent.click(more);
    return screen.queryByRole('menuitem', { name: copy.title });
  };

  it('offers it to a reader and opens the sheet', async () => {
    answer(null);
    bar();
    fireEvent.click(action()!);
    expect(await screen.findByRole('dialog', { name: copy.title })).toBeInTheDocument();
  });

  it.each([
    ['a personal deck', { deck: makeDeck({ kind: 'personal' }) }],
    ['an archived card', { item: makeItem({ status: 'archived' }) }],
    [
      'a reminder not revealed yet',
      {
        item: makeItem({
          type: 'reminder',
          reminder: { revealAt: '2999-01-01T00:00:00.000Z' } as never,
        }),
      },
    ],
  ])('does not offer it on %s', (_name, props) => {
    bar(props);
    expect(action()).toBeNull();
  });

  it('is disabled offline with the offline hint', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    bar();
    const entry = action()!;
    expect(entry).toHaveAttribute('aria-disabled', 'true');
    expect(entry).toHaveAttribute('data-tip', `${copy.title} — needs a connection`);
    fireEvent.click(entry);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
