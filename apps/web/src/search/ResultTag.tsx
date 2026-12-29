import type { ReactElement } from 'react';
import type { SearchWhy } from '@gobbit/shared';
import { useFrameLanguage } from '../i18n/reader-frame';
import { SEARCH_COPY } from './search-copy';

/** Maps a search match reason to the short tag label shown on a result. */
export function resultTagLabel(why: SearchWhy): 'text' | 'meaning' {
  return why === 'semantic' ? 'meaning' : 'text';
}

/** Small badge showing whether a result matched by words or by meaning. */
export function ResultTag({ why }: { why: SearchWhy }): ReactElement {
  const copy = SEARCH_COPY[useFrameLanguage()];
  const label = resultTagLabel(why);
  const [text, title] =
    label === 'text' ? [copy.tagText, copy.matchedWords] : [copy.tagMeaning, copy.matchedMeaning];
  return (
    <span className={`result-tag result-tag--${label}`} title={title}>
      {text}
    </span>
  );
}
