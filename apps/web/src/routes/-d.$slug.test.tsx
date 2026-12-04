import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig, DeckDetail, Me } from '@gobbit/shared';
import { queryKeys } from '../api/query-keys';
import { OWN_DECK_NOTE_COPY } from '../deck-header/own-deck-note-copy';
import { makeDeck } from '../test/fixtures';
import { testQueryClient } from '../test/render';
import { renderInRouter } from '../test/render-in-router';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
vi.mock('../deck-header/DeckHeader', () => ({ DeckHeader: () => null }));
vi.mock('../app/BottomBar', () => ({ BottomBar: () => null }));
const { respond } = await import('../test/api-mock');
const { Route } = await import('./d.$slug');

const note = { welcomeClosedAt: '2026-12-01T10:00:00.000Z' };
const deckOf = (slug: string, ownDeckNote: DeckDetail['ownDeckNote']): DeckDetail =>
  ({
    ...makeDeck({ id: `id-${slug}`, slug, name: slug, role: 'reader' }),
    welcome: null,
    ownDeckNote,
  }) as DeckDetail;
const me = { user: { id: 'u1' }, analyticsConsent: null } as unknown as Me;
const config = { analytics: null } as unknown as AppConfig;

const region = () => screen.queryByRole('region', { name: OWN_DECK_NOTE_COPY.en.label });
const findRegion = () => screen.findByRole('region', { name: OWN_DECK_NOTE_COPY.en.label });

let slug = 'a';
// What the server answers per deck slug; meAnswer can be held back to model a cold load.
let served: Record<string, DeckDetail>;
let meAnswer: Promise<Me>;

async function setup(cached: { deck?: DeckDetail; me?: Me; config?: AppConfig } = {}) {
  const queryClient = testQueryClient();
  if (cached.deck) queryClient.setQueryData(queryKeys.deck(slug), cached.deck);
  if (cached.me) queryClient.setQueryData(queryKeys.me, cached.me);
  if (cached.config) queryClient.setQueryData(queryKeys.config, cached.config);
  const Page = Route.options.component as () => React.ReactElement;
  return renderInRouter(<Page />, { queryClient });
}

beforeEach(() => {
  localStorage.clear();
  slug = 'a';
  served = { a: deckOf('a', note), b: deckOf('b', note) };
  meAnswer = Promise.resolve(me);
  vi.spyOn(Route, 'useParams').mockImplementation(() => ({ slug }) as never);
  respond.mockReset();
  respond.mockImplementation((request) => {
    if (request === 'GET /me') return meAnswer;
    if (request === 'GET /decks/{id}') return Promise.resolve(served[slug]);
    return Promise.resolve({ data: [] });
  });
});

afterEach(() => vi.restoreAllMocks());

describe('DeckLayout own-deck note latch (057, D537)', () => {
  it('a cached null followed by a fresh due answer shows the note', async () => {
    await setup({ deck: deckOf('a', null), me, config });
    expect(await findRegion()).toBeVisible();
    expect(screen.getByRole('button', { name: OWN_DECK_NOTE_COPY.en.open })).toBeVisible();
  });

  it('waits for me and config on a cold load, then decides from the fresh answer', async () => {
    let release!: (value: Me) => void;
    meAnswer = new Promise((resolve) => (release = resolve));
    await setup();
    await act(async () => {});
    expect(region()).toBeNull();
    await act(async () => release(me));
    expect(await findRegion()).toBeVisible();
  });

  it('a later refetch to non-null does not show it once the visit started without it', async () => {
    served.a = deckOf('a', null);
    const view = await setup({ me, config });
    await waitFor(() => expect(view.queryClient.getQueryData(queryKeys.deck('a'))).toBeDefined());
    expect(region()).toBeNull();
    served.a = deckOf('a', note);
    await act(() => view.queryClient.refetchQueries({ queryKey: queryKeys.deck('a') }));
    expect(region()).toBeNull();
  });

  it('a refetch to null hides a shown note', async () => {
    const view = await setup({ me, config });
    expect(await findRegion()).toBeVisible();
    act(() => void view.queryClient.setQueryData(queryKeys.deck('a'), deckOf('a', null)));
    await waitFor(() => expect(region()).toBeNull());
  });

  it('moving to another slug decides again', async () => {
    served.a = deckOf('a', null);
    const view = await setup({ me, config });
    await act(async () => {});
    expect(region()).toBeNull();
    slug = 'b';
    await act(() => view.router.navigate({ to: '/here', search: { n: 1 } } as never));
    expect(await findRegion()).toBeVisible();
  });
});
