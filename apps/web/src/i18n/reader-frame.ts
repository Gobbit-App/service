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
  '/d/$slug/archived',
  '/d/$slug/search',
  '/i/$itemId',
  '/notifications',
  '/settings',
  '/settings_/profile',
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
  '/account/reopen',
  '/settings_/delete',
  '/sign-in',
  '/auth/error',
  '/join',
];

export function useFrameLanguage(): Language {
  const reader = useReaderLanguage();
  const routeId = useRouterState({ select: (s) => s.matches.at(-1)?.routeId });
  return routeId && ENGLISH_ROUTES.includes(routeId) ? 'en' : reader;
}
