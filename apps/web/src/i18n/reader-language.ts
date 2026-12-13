import type { Language } from '@gobbit/shared/i18n';

// shortcut: pinned to 'en' until the switch PR (T051), so copy PRs are behaviour-neutral (D595)
export function useReaderLanguage(): Language {
  return 'en';
}
