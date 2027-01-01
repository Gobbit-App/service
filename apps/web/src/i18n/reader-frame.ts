import { useRouterState } from '@tanstack/react-router';
import type { Language } from '@gobbit/shared/i18n';
import { useReaderLanguage } from './reader-language';

export const READER_ROUTES: readonly string[] = [
  '/',
  '/d/$slug',
  '/d/$slug/',
  '/d/$slug/browse',
  '/d/$slug/c/$category',
  '/d/$slug/favorites',
  '/d/$slug/upcoming',
  '/d/$slug/to-check',
  '/d/$slug/archived',
  '/d/$slug/search',
  '/i/$itemId',
  '/notifications',
  '/saved',
  '/settings',
  '/settings_/profile',
  '/settings_/delete',
  '/settings_/second-step',
];

export const ENGLISH_ROUTES: readonly string[] = [
  '/d/$slug/new',
  '/i/$itemId_/edit',
  '/share',
  '/d/$slug/shares',
  '/d/$slug/review',
  '/d/$slug/import',
  '/d/$slug/links',
  '/d/$slug/log',
  '/d/$slug/settings',
  '/admin/waitlist',
  '/admin/decks',
  '/admin/domains',
  '/admin/second-step',
  '/account/reopen',
  '/set-password',
  '/second-step',
  '/sign-in',
  '/auth/error',
  '/join',
];

export function useFrameLanguage(): Language {
  const reader = useReaderLanguage();
  let routeId: string | undefined;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- the router is present or absent for the whole life of a render tree
    routeId = useRouterState({ select: (s) => s.matches.at(-1)?.routeId });
  } catch {
    // shortcut: no router means a bare component render (tests, previews), read as a reader screen; revisit if a non-router host appears
  }
  return routeId && ENGLISH_ROUTES.includes(routeId) ? 'en' : reader;
}
