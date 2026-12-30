import { useMutation } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { ASK_QUESTION_MIN } from '@gobbit/shared/search';
import { askDeck } from '../api/queries';
import { useFrameLanguage } from '../i18n/reader-frame';
import { NavLink } from '../ui/NavLink';
import { EmptyState, ErrorState, LoadingState } from '../ui/StatusViews';
import { ASK_COPY, askErrorCopy } from './ask-copy';
import { SEARCH_COPY } from './search-copy';
import { Button } from '../ui/buttons/Button';

/** Asks one question of the cards in a deck (D77). */
export function AskView({
  deckSlug,
  question,
}: {
  deckSlug: string;
  question: string;
}): ReactElement {
  const language = useFrameLanguage();
  const copy = ASK_COPY[language];
  const ask = useMutation({
    mutationFn: (q: string) => askDeck(deckSlug, q),
    networkMode: 'always',
  });
  const { data, error, isError, isIdle, isPending, mutate } = ask;
  const disabled = question.trim().length < ASK_QUESTION_MIN || isPending;

  let body: ReactElement | null;
  if (isPending) {
    body = <LoadingState label={copy.thinking} />;
  } else if (isError) {
    body = <ErrorState title={copy.failed} message={askErrorCopy(error, language)} />;
  } else if (data && !data.grounded) {
    body = (
      <EmptyState title={copy.nothing}>
        <bdi>{data.answer}</bdi>
      </EmptyState>
    );
  } else if (data) {
    body = (
      <>
        <p className="ask-view__answer" dir="auto">
          {data.answer}
        </p>
        <h3 className="ask-view__sources-title">{copy.sources}</h3>
        <ul className="ask-view__sources">
          {data.citations.map((c) => (
            <li key={c.itemId}>
              <NavLink href={`/i/${c.itemId}`}>
                <bdi>{c.title}</bdi>
              </NavLink>
            </li>
          ))}
        </ul>
      </>
    );
  } else if (isIdle) {
    body = <p className="ask-view__hint">{copy.hint}</p>;
  } else {
    body = null;
  }

  return (
    <section className="ask-view" aria-label={SEARCH_COPY[language].ask}>
      <Button
        icon="send"
        label={SEARCH_COPY[language].ask}
        className="ask-view__submit"
        disabled={disabled}
        onClick={() => mutate(question.trim())}
      />
      {body}
    </section>
  );
}

export default AskView;
