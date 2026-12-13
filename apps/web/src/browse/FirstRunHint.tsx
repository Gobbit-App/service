import { useEffect, useId, useRef, type KeyboardEvent, type ReactElement } from 'react';
import { frameOf } from '@gobbit/shared/i18n';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import { BROWSE_COPY } from './browse-copy';

/** FR-010/D338: a one-time bottom sheet with the moves. Dismiss only. */
export function FirstRunHint({ onDismiss }: { onDismiss: () => void }): ReactElement {
  const language = useFrameLanguage();
  const copy = BROWSE_COPY[language];
  const frame = frameOf(language);
  const titleId = useId();
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    button.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      onDismiss();
    } else if (event.key === 'Tab') {
      // The only control: keep focus inside the dialog.
      event.preventDefault();
      button.current?.focus();
    }
  };

  return (
    <div className="browse-hint" lang={frame.lang} dir={frame.dir} onKeyDown={onKeyDown}>
      <div className="browse-hint__sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 className="browse-hint__title" id={titleId}>
          {copy.hintTitle}
        </h2>
        <ol className="browse-hint__tips">
          {copy.hintTips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ol>
        <Button
          ref={button}
          icon="check"
          label={copy.gotIt}
          className="browse-hint__ok"
          onClick={onDismiss}
        />
      </div>
    </div>
  );
}
