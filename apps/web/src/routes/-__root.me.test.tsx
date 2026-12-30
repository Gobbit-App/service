import { onlineManager, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { meQuery } from '../api/queries';
import { forgetDevice } from '../api/session';
import { testQueryClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
vi.mock('../analytics/ConsentPrompt', () => ({ ConsentPrompt: () => null }));
vi.mock('../app/ServiceWorkerUpdate', () => ({ ServiceWorkerUpdate: () => null }));
const { respond } = await import('../test/api-mock');
const { Route } = await import('./__root');

const meWith = (id: string, readerLanguage: string) => ({ user: { id }, readerLanguage });

/** Most screens read `me` themselves. */
function Page() {
  const me = useQuery(meQuery());
  return (
    <>
      <p>Page body</p>
      <button onClick={() => void me.refetch()}>{me.data?.user.id ?? 'refetch'}</button>
    </>
  );
}

async function start(at: string, cachedMe?: object) {
  const root = createRootRoute({ component: Route.options.component! });
  const routes = ['/saved', '/sign-in'].map((path) =>
    createRoute({ getParentRoute: () => root, path, component: Page }),
  );
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  await act(() => router.load());
  const queryClient = testQueryClient();
  if (cachedMe) queryClient.setQueryData(meQuery().queryKey, cachedMe as never);
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 50)));
  await settle();
  return { router, queryClient, settle, app: view.container.querySelector('.app')! };
}

beforeEach(() => {
  localStorage.clear();
  respond.mockReset();
});

describe('RootLayout with the real reader language (SC-004, 065 FR-015)', () => {
  it('a failing me on a new device ends in the page, not an endless loading', async () => {
    respond.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 2));
      throw new ApiError(500, null);
    });
    await start('/saved');
    expect(screen.getByText('Page body')).toBeInTheDocument();
    expect(respond.mock.calls.length).toBeLessThan(5);
  });

  it.each([
    ['en', 'en'],
    ['en', 'he'],
    ['he', 'he'],
    ['he', 'en'],
  ])('password sign-in: %s reader then %s reader', async (before, after) => {
    respond.mockResolvedValue(meWith('u1', before));
    const { router, queryClient, settle, app } = await start('/sign-in');
    respond.mockClear().mockResolvedValue(meWith('u2', after));
    await act(() =>
      forgetDevice({ queryClient, removePersisted: async () => {}, clearDrafts: async () => {} }),
    );
    await act(() => router.navigate({ to: '/saved' }));
    await settle();
    expect(respond).toHaveBeenCalledWith('GET /me');
    expect(app.getAttribute('lang')).toBe(after);
    expect(screen.getByText('Page body')).toBeInTheDocument();
  });

  it('password sign-in that ends on the same screen (Join) loads the next person', async () => {
    respond.mockResolvedValue(meWith('u1', 'he'));
    const { router, queryClient, settle, app } = await start('/sign-in');
    respond.mockClear().mockResolvedValue(meWith('u2', 'en'));
    await act(() =>
      forgetDevice({ queryClient, removePersisted: async () => {}, clearDrafts: async () => {} }),
    );
    await act(async () => screen.getByRole('button').click());
    await settle();
    expect(respond).toHaveBeenCalledWith('GET /me');
    expect(screen.getByText('u2')).toBeInTheDocument();
    await act(() => router.navigate({ to: '/saved' }));
    await settle();
    expect(app.getAttribute('lang')).toBe('en');
    expect(screen.getByText('Page body')).toBeInTheDocument();
  });

  it.each([
    ['nothing cached', undefined],
    ['a me cached before readerLanguage existed', { user: { id: 'u1' } }],
  ])('offline with no stored language shows the page: %s', async (_name, cached) => {
    onlineManager.setOnline(false);
    try {
      await start('/saved', cached);
      expect(screen.getByText('Page body')).toBeInTheDocument();
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
