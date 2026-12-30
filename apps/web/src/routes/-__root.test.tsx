import { QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeckDetail } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { ApiError } from '../api/api-error';
import { DeckWelcome } from '../deck-header/DeckWelcome';
import { WELCOME_COPY } from '../deck-header/welcome-copy';
import { JoinScreen } from '../invites/JoinScreen';
import { makeDeck } from '../test/fixtures';
import { testQueryClient } from '../test/render';
import { UI_COPY } from '../ui/ui-copy';

const reader = vi.hoisted(() => ({ language: 'en' as Language, ready: true }));
vi.mock('../i18n/reader-language', () => ({
  useReaderLanguage: () => reader.language,
  useReaderLanguageReady: () => reader.ready,
  useSetReaderLanguage: () => vi.fn(),
}));
vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
vi.mock('../analytics/ConsentPrompt', () => ({ ConsentPrompt: () => null }));
vi.mock('../app/ServiceWorkerUpdate', () => ({ ServiceWorkerUpdate: () => null }));
const { respond } = await import('../test/api-mock');
const { Route } = await import('./__root');

const Page = () => <p>Page body</p>;

/** The real root layout over one route whose id is `path`, which is what picks the frame. */
async function renderAt(path: string, component: () => ReactElement = Page) {
  const root = createRootRoute({ component: Route.options.component! });
  const route = createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [path.replace('$slug', 'family')] }),
  });
  await act(() => router.load());
  const view = render(
    <QueryClientProvider client={testQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await act(async () => {});
  return view.container.querySelector('.app')!;
}

/** The nearest declared value, as the browser resolves it. */
const inherited = (element: Element, name: 'lang' | 'dir') =>
  element.closest(`[${name}]`)?.getAttribute(name);

beforeEach(() => {
  reader.language = 'he';
  reader.ready = true;
  document.documentElement.lang = 'en';
  respond.mockReset();
  respond.mockResolvedValue({ data: [] });
});

describe('RootLayout reader frame (061, D588)', () => {
  it.each([
    ['he', '/saved', 'he', 'rtl'],
    ['en', '/saved', 'en', 'ltr'],
    ['he', '/sign-in', 'en', 'ltr'],
  ] as const)('a %s reader on %s gets lang=%s dir=%s', async (language, path, lang, dir) => {
    reader.language = language;
    const app = await renderAt(path);
    expect(app).toHaveAttribute('lang', lang);
    expect(app).toHaveAttribute('dir', dir);
    expect(document.documentElement).toHaveAttribute('lang', 'en');
    expect(document.documentElement).not.toHaveAttribute('dir');
  });

  it("keeps 054's deck frame on an English deck's /join", async () => {
    respond.mockImplementation(async (request) => {
      if (request === 'GET /me') throw new ApiError(401, null);
      return {
        state: 'waiting',
        deckName: 'Family',
        inviterName: 'Ana',
        role: 'editor',
        language: 'en',
      };
    });
    await renderAt('/join', () => <JoinScreen token="tok" />);
    const heading = await screen.findByRole('heading', { name: 'Family' });
    expect(inherited(heading, 'lang')).toBe('en');
    expect(inherited(heading, 'dir')).toBe('ltr');
  });

  it("keeps an English deck's welcome left to right", async () => {
    const deck = {
      ...makeDeck({ id: 'd1', slug: 'family', name: 'Family', role: 'reader' }),
      welcome: { membershipId: 'm1', inviter: null },
      ownDeckNote: null,
    } as DeckDetail;
    const app = await renderAt('/d/$slug', () => (
      <DeckWelcome deck={deck} setSearchOpen={() => {}} />
    ));
    const start = screen.getByRole('button', { name: WELCOME_COPY.en.start });
    const dialog = start.closest('[role="dialog"], dialog')!;
    expect(dialog).toHaveAttribute('lang', 'en');
    expect(dialog).toHaveAttribute('dir', 'ltr');
    expect(app).toHaveAttribute('dir', 'rtl');
  });
});

describe('RootLayout before the reader language is known (SC-004)', () => {
  beforeEach(() => {
    reader.ready = false;
  });

  it.each(['/saved', '/settings', '/d/$slug'])('shows loading instead of %s', async (path) => {
    await renderAt(path);
    expect(screen.getByText(UI_COPY.he.loading)).toBeInTheDocument();
    expect(screen.queryByText('Page body')).toBeNull();
  });

  it('does not hold back an English route', async () => {
    await renderAt('/sign-in');
    expect(screen.getByText('Page body')).toBeInTheDocument();
  });
});
