import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem, makeReminder } from '../test/fixtures';
import { renderWithClient } from '../test/render';
import { currentToast, dismissToast } from '../ui/toast-store';

const GET = vi.fn();
const POST = vi.fn();
const DELETE = vi.fn();
const PUT = vi.fn();
const PATCH = vi.fn();
const unwrap = vi.fn();
vi.mock('../api/client', () => ({ api: { GET, POST, DELETE, PUT, PATCH }, unwrap }));
const { CardActionBar, OFFLINE_REASON } = await import('./CardActionBar');
const { DELETE_CONFIRM } = await import('../items/use-card-lifecycle');

const published = makeItem({ id: 'i1' });
const archived = makeItem({ id: 'i1', status: 'archived' });
const deleted = makeItem({ id: 'i1', deletedAt: '2026-01-02T00:00:00.000Z' });

const bar = () => screen.getByRole('group', { name: 'Card actions' });
const barNames = () =>
  Array.from(bar().querySelectorAll('button, a')).map((el) => el.getAttribute('aria-label'));

function openMenu(): void {
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
}
const menuNames = () => screen.queryAllByRole('menuitem').map((el) => el.textContent);

beforeEach(() => {
  GET.mockReset();
  POST.mockReset();
  DELETE.mockReset();
  PUT.mockReset();
  PATCH.mockReset();
  unwrap.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  const toast = currentToast();
  if (toast) dismissToast(toast.id);
});

describe('CardActionBar (D213)', () => {
  it('gives a reader Favorite and Share only, no menu', () => {
    renderWithClient(<CardActionBar item={published} deckSlug="family" role="reader" />);
    expect(barNames()).toEqual(['Add to favorites', 'Share']);
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
  });

  it('gives an owner Edit, Favorite, Share and History/Archive/Delete in the menu', () => {
    renderWithClient(<CardActionBar item={published} deckSlug="family" role="owner" />);
    expect(barNames()).toEqual(['Edit', 'Add to favorites', 'Share', 'More actions']);
    openMenu();
    expect(menuNames()).toEqual(['History', 'Still correct', 'Archive', 'Delete']);
    expect(screen.getByRole('menuitem', { name: 'History' })).toHaveAttribute(
      'href',
      '/d/family/log?item=i1',
    );
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveClass('menu__item--danger');
  });

  it('puts Restore in the bar for an archived card', () => {
    renderWithClient(<CardActionBar item={archived} deckSlug="family" role="owner" />);
    expect(barNames()).toContain('Restore');
    openMenu();
    expect(menuNames()).toEqual(['History', 'Delete']);
  });

  it('shows only Undelete on a deleted card', () => {
    renderWithClient(<CardActionBar item={deleted} deckSlug="family" role="owner" />);
    expect(barNames()).toEqual(['Undelete']);
  });

  it('archives from the menu, toasts with Undo and reports back', async () => {
    const onDone = vi.fn();
    renderWithClient(
      <CardActionBar item={published} deckSlug="family" role="editor" onDone={onDone} />,
    );
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));

    await waitFor(() =>
      expect(POST).toHaveBeenCalledWith('/items/{id}/archive', { params: { path: { id: 'i1' } } }),
    );
    expect(onDone).toHaveBeenCalledWith('archive');
    expect(currentToast()?.message).toBe('Card archived');
    expect(currentToast()?.action?.label).toBe('Undo');

    act(() => currentToast()!.action!.onAction());
    await waitFor(() =>
      expect(POST).toHaveBeenLastCalledWith('/items/{id}/restore', {
        params: { path: { id: 'i1' } },
      }),
    );
  });

  it('asks before deleting and sends nothing when cancelled', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderWithClient(<CardActionBar item={published} deckSlug="family" role="owner" />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));

    expect(confirm).toHaveBeenCalledWith(DELETE_CONFIRM);
    expect(DELETE).not.toHaveBeenCalled();
    expect(currentToast()).toBeNull();
  });

  it('deletes after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderWithClient(<CardActionBar item={published} deckSlug="family" role="owner" />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));

    await waitFor(() => expect(DELETE).toHaveBeenCalledTimes(1));
    expect(currentToast()?.message).toBe('Card deleted');
  });

  it('shows the server problem when the action fails', async () => {
    unwrap.mockRejectedValue(new Error('offline'));
    renderWithClient(<CardActionBar item={archived} deckSlug="family" role="editor" />);
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(currentToast()?.message).toMatch(/Couldn't restore the card/));
  });

  it('keeps server actions visible offline but explains and ignores them', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderWithClient(<CardActionBar item={archived} deckSlug="family" role="owner" />);
    const restore = screen.getByRole('button', { name: 'Restore' });
    expect(restore).toHaveAttribute('aria-disabled', 'true');
    expect(restore).toHaveAttribute('data-tip', `Restore — ${OFFLINE_REASON}`);
    fireEvent.click(restore);
    expect(POST).not.toHaveBeenCalled();
    expect(screen.queryByText(/these actions need a connection/)).not.toBeInTheDocument();
  });

  describe('link checks (D165)', () => {
    const health = { status: 'dead' as const, checkedAt: '2026-10-20T06:30:00.000Z' };
    const flagged = makeItem({
      id: 'i1',
      type: 'link',
      payload: { url: 'https://e.com' },
      linkHealth: health,
    });

    it('puts Check again in the bar and Dismiss in the menu for editors', () => {
      renderWithClient(<CardActionBar item={flagged} deckSlug="family" role="editor" />);
      expect(barNames()).toContain('Check again');
      openMenu();
      expect(menuNames()).toEqual(['Dismiss', 'Archive']);
    });

    it('shows no link actions to readers or on healthy links', () => {
      renderWithClient(<CardActionBar item={flagged} deckSlug="family" role="reader" />);
      expect(screen.queryByRole('button', { name: 'Check again' })).not.toBeInTheDocument();
      renderWithClient(
        <CardActionBar item={{ ...flagged, linkHealth: null }} deckSlug="family" role="editor" />,
      );
      expect(screen.queryByRole('button', { name: 'Check again' })).not.toBeInTheDocument();
    });

    it('Check again posts and toasts the result', async () => {
      unwrap.mockResolvedValue({ ...flagged, linkHealth: null });
      renderWithClient(<CardActionBar item={flagged} deckSlug="family" role="editor" />);
      fireEvent.click(screen.getByRole('button', { name: 'Check again' }));

      await waitFor(() => expect(currentToast()?.message).toBe('Link looks fine'));
      expect(POST).toHaveBeenCalledWith('/items/{id}/link-check', {
        params: { path: { id: 'i1' } },
      });
    });

    it('Dismiss deletes the flag and clears it from the cached card', async () => {
      const { queryClient } = renderWithClient(
        <CardActionBar item={flagged} deckSlug="family" role="editor" />,
      );
      queryClient.setQueryData(['item', 'i1'], flagged);
      openMenu();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Dismiss' }));

      await waitFor(() => expect(currentToast()?.message).toBe('Note dismissed'));
      expect(DELETE).toHaveBeenCalledWith('/items/{id}/link-check/flag', {
        params: { path: { id: 'i1' } },
      });
      expect(
        queryClient.getQueryData<{ linkHealth: unknown }>(['item', 'i1'])?.linkHealth,
      ).toBeNull();
    });

    it('shows the rate limit detail when Check again is refused', async () => {
      const { ApiError } = await import('../api/api-error');
      unwrap.mockRejectedValue(
        new ApiError(429, {
          type: '/problems/rate-limited',
          title: 'Too many',
          status: 429,
          detail: 'Try again later.',
        }),
      );
      renderWithClient(<CardActionBar item={flagged} deckSlug="family" role="editor" />);
      fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
      await waitFor(() => expect(currentToast()?.message).toBe('Try again later.'));
    });
  });

  describe('reminders (037)', () => {
    const reminder = makeReminder({}, { id: 'r1', title: 'Pay the plumber' });

    it('gives a dismisser Dismiss, which opens the dialog', () => {
      renderWithClient(<CardActionBar item={reminder} deckSlug="family" role="reader" />);
      expect(barNames()).toEqual(['Add to favorites', 'Share', 'Dismiss']);
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      expect(screen.getByRole('dialog', { name: 'Dismiss “Pay the plumber”' })).toBeInTheDocument();
    });

    it('offers no Dismiss to non-dismissers, closed or hidden reminders', () => {
      const cases = [
        makeReminder({ canDismiss: false }),
        makeReminder({ state: 'done' }, { status: 'archived' }),
        makeReminder({}, { status: 'proposed' }),
      ];
      for (const item of cases) {
        const { unmount } = renderWithClient(
          <CardActionBar item={item} deckSlug="family" role="owner" />,
        );
        expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
        unmount();
      }
    });

    it('explains and ignores Dismiss offline', () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      renderWithClient(<CardActionBar item={reminder} deckSlug="family" role="reader" />);
      const dismiss = screen.getByRole('button', { name: 'Dismiss' });
      expect(dismiss).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(dismiss);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('Add to calendar (042)', () => {
    const event = makeItem({
      id: 'e1',
      type: 'event',
      title: 'School fair',
      payload: { allDay: false, start: '2026-12-03T16:00:00.000Z', timeZone: 'UTC' },
    });

    it('is in the bar for any role, offline too, and saves <title>.ics', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      const createObjectURL = vi.fn(() => 'blob:ics');
      Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      renderWithClient(<CardActionBar item={event} deckSlug="family" role="reader" />);
      expect(barNames()).toEqual(['Add to favorites', 'Share', 'Add to calendar']);

      fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }));
      await waitFor(() => expect(click).toHaveBeenCalled());
      const anchor = click.mock.instances[0] as unknown as HTMLAnchorElement;
      expect(anchor.download).toBe('School fair.ics');
      const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
      expect(blob.type).toBe('text/calendar;charset=utf-8');
      expect(await blob.text()).toContain('DTSTART:20261203T160000Z');
    });

    it('says so when the payload is not a readable event', async () => {
      renderWithClient(
        <CardActionBar item={{ ...event, payload: {} }} deckSlug="family" role="owner" />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }));
      await waitFor(() => expect(currentToast()?.message).toBe("Couldn't make the calendar file"));
    });

    it('is not offered on other cards or deleted events', () => {
      for (const item of [published, { ...event, deletedAt: '2026-01-02T00:00:00.000Z' }]) {
        const { unmount } = renderWithClient(
          <CardActionBar item={item} deckSlug="family" role="owner" />,
        );
        expect(screen.queryByRole('button', { name: 'Add to calendar' })).not.toBeInTheDocument();
        unmount();
      }
    });
  });
  describe('Mute (042, D364)', () => {
    const state = {
      startsAt: '2026-12-03T16:00:00.000Z',
      endsAt: '2026-12-03T18:00:00.000Z',
      allDay: false,
      timeZone: 'UTC',
      notices: [],
      muted: false,
      inAudience: true,
      canEditNotify: false,
    };
    const event = makeItem({
      id: 'e1',
      type: 'event',
      title: 'School fair',
      payload: { allDay: false, start: '2026-12-03T16:00:00.000Z', timeZone: 'UTC' },
      event: state,
    });

    it('offers Mute in the menu to a reader in the audience and calls PUT', async () => {
      renderWithClient(<CardActionBar item={event} deckSlug="family" role="reader" />);
      openMenu();
      expect(menuNames()).toEqual(['Mute notifications']);
      fireEvent.click(screen.getByRole('menuitem', { name: 'Mute notifications' }));
      await waitFor(() => expect(currentToast()?.message).toBe('Notifications muted'));
      expect(PUT).toHaveBeenCalledWith('/items/{id}/mute', { params: { path: { id: 'e1' } } });
    });

    it('offers Unmute once muted and calls DELETE', async () => {
      const muted = { ...event, event: { ...state, muted: true } };
      renderWithClient(<CardActionBar item={muted} deckSlug="family" role="reader" />);
      openMenu();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Unmute notifications' }));
      await waitFor(() => expect(currentToast()?.message).toBe('Notifications on'));
      expect(DELETE).toHaveBeenCalledWith('/items/{id}/mute', { params: { path: { id: 'e1' } } });
    });

    it('is not offered outside the audience', () => {
      const outside = { ...event, event: { ...state, inAudience: false } };
      renderWithClient(<CardActionBar item={outside} deckSlug="family" role="reader" />);
      expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
    });

    it('explains itself offline and sends nothing', () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      renderWithClient(<CardActionBar item={event} deckSlug="family" role="reader" />);
      openMenu();
      const item = screen.getByRole('menuitem', { name: /Mute notifications/ });
      fireEvent.click(item);
      expect(PUT).not.toHaveBeenCalled();
    });
  });

  describe('survey reveal (056)', () => {
    const survey = (payload: Record<string, unknown>) =>
      makeItem({ id: 's1', type: 'survey', payload: { answers: ['a', 'b'], ...payload } });
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const past = new Date(Date.now() - 86_400_000).toISOString();

    it('offers Show results now to managers of a closed survey before its deadline', async () => {
      unwrap.mockResolvedValue(survey({}));
      renderWithClient(
        <CardActionBar
          item={survey({ deadline: future, resultsOpen: false })}
          deckSlug="family"
          role="owner"
        />,
      );
      openMenu();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Show results now' }));
      expect(
        screen.getByText("Show results to everyone now? This can't be undone."),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Show results now' }));
      await waitFor(() =>
        expect(PATCH).toHaveBeenCalledWith(
          '/items/{id}',
          expect.objectContaining({
            body: { payload: expect.objectContaining({ resultsOpen: true }) },
          }),
        ),
      );
    });

    it.each([
      ['reader', 'reader', { deadline: future }],
      ['open results', 'owner', { deadline: future, resultsOpen: true }],
      ['passed deadline', 'owner', { deadline: past }],
    ] as const)('hides it for %s', (_n, role, payload) => {
      renderWithClient(<CardActionBar item={survey(payload)} deckSlug="family" role={role} />);
      if (role === 'owner') openMenu();
      expect(screen.queryByRole('menuitem', { name: 'Show results now' })).not.toBeInTheDocument();
    });
  });
});

describe('CardActionBar "Still correct" (069)', () => {
  const old = '2020-01-01T00:00:00.000Z';
  const due = makeItem({ id: 'i1', verifiedAt: old });
  const show = (item = due, role: 'owner' | 'editor' | 'reader' = 'owner') =>
    renderWithClient(<CardActionBar item={item} deckSlug="family" role={role} />);
  const offered = () => {
    if (screen.queryByRole('button', { name: 'Still correct' })) return 'bar';
    if (!screen.queryByRole('button', { name: 'More actions' })) return 'none';
    openMenu();
    return screen.queryByRole('menuitem', { name: 'Still correct' }) ? 'menu' : 'none';
  };

  it.each([
    ['the publish date', due],
    ['the last check', { ...due, verifiedAt: new Date().toISOString(), lastCheckedAt: old }],
    ['a cached card without the field', { ...due, lastCheckedAt: undefined }],
  ])('is on the bar when due by %s', (_name, item) => {
    show(item as typeof due);
    expect(offered()).toBe('bar');
  });

  it('is in "More actions" when not due', () => {
    show({ ...due, lastCheckedAt: new Date().toISOString() });
    expect(offered()).toBe('menu');
  });

  it('is in "More actions" when a flagged link already has the bar place', () => {
    show({
      ...due,
      type: 'link',
      payload: { url: 'https://e.com' },
      linkHealth: { status: 'dead', checkedAt: old },
    } as typeof due);
    expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument();
    expect(offered()).toBe('menu');
  });

  it.each([
    ['a role without item.publish', due, 'editor'],
    ['a reader', due, 'reader'],
    ['an event', { ...due, type: 'event' }, 'owner'],
    ['a reminder', { ...due, type: 'reminder' }, 'owner'],
    ['a survey', { ...due, type: 'survey' }, 'owner'],
    ['a proposal', { ...due, status: 'proposed' }, 'owner'],
    ['an archived card', { ...due, status: 'archived' }, 'owner'],
    ['a deleted card', { ...due, deletedAt: old }, 'owner'],
  ] as const)('is absent for %s', (_name, item, role) => {
    show(item as typeof due, role);
    expect(offered()).toBe('none');
  });

  it('marks the card', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Still correct' }));
    await waitFor(() =>
      expect(POST).toHaveBeenCalledWith('/items/{id}/still-correct', {
        params: { path: { id: 'i1' } },
      }),
    );
  });

  it('explains and ignores a press when offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show();
    const button = screen.getByRole('button', { name: 'Still correct' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('data-tip', `Still correct — ${OFFLINE_REASON}`);
    fireEvent.click(button);
    expect(POST).not.toHaveBeenCalled();
  });
});
