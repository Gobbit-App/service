import { renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InvitePreview } from '@gobbit/shared';
import { queryKeys } from '../api/query-keys';
import { testQueryClient } from '../test/render';
import { makeDeck } from '../test/fixtures';

const { route } = vi.hoisted(() => ({
  route: {
    routeId: '/d/$slug/',
    params: {} as Record<string, string>,
    search: {} as Record<string, string>,
  },
}));
vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ matches: [{ routeId: '__root__', params: {}, search: {} }, route] }),
}));
vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond } = await import('../test/api-mock');
const { useDeckLanguage } = await import('./use-deck-language');

const preview = (language: 'en' | 'he') => ({ language }) as unknown as InvitePreview;

function setup(seed?: (qc: ReturnType<typeof testQueryClient>) => void) {
  const qc = testQueryClient();
  seed?.(qc);
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
  return renderHook(() => useDeckLanguage(), { wrapper });
}

beforeEach(() => {
  respond.mockReset();
  route.routeId = '/d/$slug/';
  route.params = { slug: 'family' };
  route.search = {};
  vi.spyOn(navigator, 'language', 'get').mockReturnValue('he-IL');
});

describe('useDeckLanguage (D499)', () => {
  it('uses the deck from the persisted cache under /d/$slug, with no request', () => {
    const { result } = setup((qc) =>
      qc.setQueryData(queryKeys.deck('family'), makeDeck({ language: 'he' })),
    );
    expect(result.current).toEqual({ language: 'he', pending: false });
    expect(respond).not.toHaveBeenCalled();
  });

  it('is pending, in English, while the deck query loads', async () => {
    respond.mockReturnValue(new Promise(() => {}));
    const { result } = setup();
    expect(result.current).toEqual({ language: 'en', pending: true });
  });

  it('settles on the deck language once it arrives', async () => {
    respond.mockResolvedValue(makeDeck({ language: 'he' }));
    const { result } = setup();
    await waitFor(() => expect(result.current).toEqual({ language: 'he', pending: false }));
  });

  it('falls back to English, not pending, when the deck query fails', async () => {
    respond.mockRejectedValue(new Error('offline'));
    const { result } = setup();
    await waitFor(() => expect(result.current).toEqual({ language: 'en', pending: false }));
  });

  it('uses the invite preview keyed by t on /join', () => {
    route.routeId = '/join';
    route.params = {};
    route.search = { t: 'tok' };
    const { result } = setup((qc) =>
      qc.setQueryData(queryKeys.invitePreview('tok'), preview('he')),
    );
    expect(result.current).toEqual({ language: 'he', pending: false });
  });

  it('is English and not pending on any other route, whatever the browser says', () => {
    route.routeId = '/i/$itemId';
    route.params = { itemId: 'x' };
    const { result } = setup((qc) =>
      qc.setQueryData(queryKeys.deck('family'), makeDeck({ language: 'he' })),
    );
    expect(result.current).toEqual({ language: 'en', pending: false });
  });
});
