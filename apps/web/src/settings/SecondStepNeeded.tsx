import type { ReactElement } from 'react';
import { PROBLEM_COPY } from '../api/problem-messages';
import { SECOND_STEP_NOTE_COPY } from '../deck-header/second-step-note-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { ButtonRow } from '../ui/buttons/ButtonRow';

/** 072: what a refused screen shows when the way on is to set up a second step. */
export function SecondStepNeeded(): ReactElement {
  const language = useFrameLanguage();
  return (
    <section className="error-state" role="alert">
      <p>{PROBLEM_COPY[language].notSetUp}</p>
      <ButtonRow>
        <ButtonLink
          href="/settings/second-step"
          icon="forward"
          label={SECOND_STEP_NOTE_COPY[language].setUp}
        />
      </ButtonRow>
    </section>
  );
}
