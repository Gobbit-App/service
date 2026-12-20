import { useSyncExternalStore, type ReactElement } from 'react';
import { frameOf } from '@gobbit/shared/i18n';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { CONTINUE_ON_MAIN_COPY } from './continue-on-main-copy';
import { getDeckHost } from './host';

let target: string | null = null;
const listeners = new Set<() => void>();

/** D599: an account-action refusal (or an account destination) on a deck host sends the person to the main site. */
export function showContinueOnMain(mainUrl: string): void {
  target = mainUrl;
  listeners.forEach((l) => l());
}

export function useContinueOnMainTarget(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => target,
  );
}

export function ContinueOnMain({ mainUrl }: { mainUrl: string }): ReactElement {
  const language = getDeckHost()?.language ?? 'en';
  const copy = CONTINUE_ON_MAIN_COPY[language];
  const frame = frameOf(language);
  return (
    <main
      className="page page--narrow"
      {...(language === 'he' ? { lang: frame.lang, dir: frame.dir } : {})}
    >
      <section className="error-state">
        <p>{copy.message}</p>
        <ButtonLink document href={mainUrl} icon="forward" label={copy.continue} />
      </section>
    </main>
  );
}
