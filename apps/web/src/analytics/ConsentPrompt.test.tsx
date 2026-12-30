import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyticsConsent, AppConfig, Me } from '@gobbit/shared';
import { ApiError } from '../api/api-error';
import { queryKeys } from '../api/query-keys';
import { makeDeck } from '../test/fixtures';
import { renderWithClient, testQueryClient } from '../test/render';
import { ANALYTICS_PROMPT_COPY } from '@gobbit/shared/analytics';

const { routeState } = vi.hoisted(() => ({
  routeState: { routeId: '/d/$slug/', params: {} as Record<string, string> },
}));
vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({
      matches: [
        { routeId: '__root__', params: {} },
        { routeId: routeState.routeId, params: routeState.params },
      ],
    }),
}));
vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { ConsentPrompt } = await import('./ConsentPrompt');

const ANALYTICS = { siteId: 'site-1', host: 'gobbit.example' };
const UNANSWERED: AnalyticsConsent = { value: 'unanswered', at: null, source: null };

const config = (analytics: AppConfig['analytics']): AppConfig => ({
  analytics,
  cloudinaryCloudName: null,
  commit: 'test',
  search: { semantic: false, ask: false },
  ingest: { enabled: false, emailDomain: null, shortcutUrl: null },
  push: null,
  auth: { google: false },
  host: null,
  media: { maxBytes: { image: 8388608, pdf: 10485760, audio: 15728640, video: 26214400 } },
});

function setup({
  analytics = ANALYTICS,
  consent = UNANSWERED,
  deck,
}: {
  analytics?: AppConfig['analytics'];
  consent?: AnalyticsConsent;
  deck?: ReturnType<typeof makeDeck>;
} = {}) {
  const queryClient = testQueryClient();
  queryClient.setQueryData(queryKeys.config, config(analytics));
  queryClient.setQueryData<Me>(queryKeys.me, {
    user: { id: 'u1', email: 'a@b.c', displayName: 'A' },
    profile: {
      username: null,
      firstName: null,
      lastName: null,
      location: null,
      avatar: null,
      initials: 'A',
    },
    decks: [],
    isPlatformAdmin: false,
    smartShare: false,
    analyticsConsent: consent,
    readerLanguage: 'en',
  });
  if (deck) queryClient.setQueryData(queryKeys.deck(deck.slug), deck);
  renderWithClient(<ConsentPrompt />, { queryClient });
  return { queryClient };
}

const region = () => screen.queryByRole('dialog', { name: 'Help improve Gobbit?' });

beforeEach(() => {
  vi.restoreAllMocks();
  respond.mockReset();
  requests.mockClear();
  routeState.routeId = '/d/$slug/';
  routeState.params = {};
});

describe('ConsentPrompt (D263, a wall since D281)', () => {
  it('asks an unanswered member in a labelled dialog with Allow as the main answer and No thanks as a link', () => {
    setup();
    expect(region()).toBeInTheDocument();
    const allow = screen.getByRole('button', { name: 'Allow' });
    const decline = screen.getByRole('button', { name: 'No thanks' });
    expect(allow.className).not.toContain('button--link');
    expect(decline.className).toContain('button--link');
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('Escape does not skip the question', () => {
    setup();
    const cancel = new Event('cancel', { cancelable: true });
    region()!.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(region()).toBeInTheDocument();
  });

  it('waits while offline (the answer is saved on the account)', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    setup();
    expect(region()).toBeNull();
  });

  it('shows nothing when analytics is off or the member already answered', () => {
    setup({ analytics: null });
    expect(region()).toBeNull();
  });

  it('shows nothing after an answer', () => {
    setup({ consent: { value: 'declined', at: '2026-11-01T10:00:00.000Z', source: 'settings' } });
    expect(region()).toBeNull();
  });

  it.each(['/i/$itemId_/edit', '/d/$slug/new', '/d/$slug/browse', '/sign-in'])(
    'never shows on %s',
    (routeId) => {
      routeState.routeId = routeId;
      setup();
      expect(region()).toBeNull();
    },
  );

  it('"No thanks" saves with source prompt and hides', async () => {
    respond.mockResolvedValueOnce({
      value: 'declined',
      at: '2026-11-03T10:00:00.000Z',
      source: 'prompt',
    });
    const { queryClient } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'No thanks' }));
    await waitFor(() => expect(region()).toBeNull());
    const call = requests.mock.calls.find(([r]) => r === 'PUT /me/analytics-consent');
    expect((call?.[1] as { body: unknown }).body).toEqual({ value: 'declined', source: 'prompt' });
    expect(queryClient.getQueryData<Me>(queryKeys.me)?.analyticsConsent.value).toBe('declined');
  });

  it('a failed save keeps the prompt and says so', async () => {
    respond.mockRejectedValueOnce(new ApiError(500, { status: 500 }));
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t save your choice');
    expect(region()).toBeInTheDocument();
  });
});

describe('ConsentPrompt in a Hebrew deck (054, D499, FR-013)', () => {
  const he = ANALYTICS_PROMPT_COPY.he;
  const hebrewDeck = () => makeDeck({ slug: 'mishpacha', language: 'he' });
  const heRegion = () => screen.queryByRole('dialog', { name: he.title });

  beforeEach(() => {
    routeState.params = { slug: 'mishpacha' };
  });

  it('waits while the deck query is pending, with no English flash', async () => {
    respond.mockReturnValue(new Promise(() => {}));
    setup();
    expect(region()).toBeNull();
    expect(heRegion()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('asks in Hebrew with the frame on the dialog and Allow as the main choice', () => {
    setup({ deck: hebrewDeck() });
    const dialog = heRegion();
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('lang', 'he');
    expect(dialog).toHaveAttribute('dir', 'rtl');
    expect(dialog).toHaveTextContent(he.text);
    const allow = screen.getByRole('button', { name: he.allow });
    const decline = screen.getByRole('button', { name: he.decline });
    expect(allow.className).not.toContain('button--link');
    expect(decline.className).toContain('button--link');
  });

  it('keeps English tab order, Escape and no close button', () => {
    setup({ deck: hebrewDeck() });
    const buttons = screen.getAllByRole('button').map((b) => b.textContent);
    expect(buttons).toEqual([he.allow, he.decline]);
    const cancel = new Event('cancel', { cancelable: true });
    heRegion()!.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(heRegion()).toBeInTheDocument();
  });

  it('shows the failure line in Hebrew', async () => {
    respond.mockRejectedValueOnce(new ApiError(500, { status: 500 }));
    setup({ deck: hebrewDeck() });
    fireEvent.click(screen.getByRole('button', { name: he.allow }));
    expect(await screen.findByRole('alert')).toHaveTextContent(he.failed);
  });

  it('stays English in an English deck', () => {
    setup({ deck: makeDeck({ slug: 'mishpacha', language: 'en' }) });
    expect(region()).toBeInTheDocument();
    expect(region()).not.toHaveAttribute('dir', 'rtl');
  });
});
