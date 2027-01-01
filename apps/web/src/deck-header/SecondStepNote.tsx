import type { ReactElement } from 'react';
import type { DeckDetail } from '@gobbit/shared';
import { frameOf } from '@gobbit/shared/i18n';
import { currentReturnPath } from '../app/return-path';
import { rememberSecondStepReturn } from '../settings/second-step-return';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { isPlainClick } from '../ui/NavLink';
import { SECOND_STEP_NOTE_COPY } from './second-step-note-copy';

/** 072: tells a maintainer or owner without a second step why the deck tools are gone. */
export function SecondStepNote({ deck }: { deck: DeckDetail }): ReactElement | null {
  if (!deck.heldRole) return null;
  const copy = SECOND_STEP_NOTE_COPY[deck.language];
  const { lang, dir } = frameOf(deck.language);
  return (
    <section
      className="own-deck-note"
      aria-label={copy.label}
      lang={lang}
      dir={dir}
      onClickCapture={(event) => {
        if (isPlainClick(event) && (event.target as Element).closest('a')) {
          rememberSecondStepReturn(currentReturnPath());
        }
      }}
    >
      <span className="own-deck-note__text">{copy.message}</span>
      <ButtonLink href="/settings/second-step" icon="forward" label={copy.setUp} />
    </section>
  );
}
