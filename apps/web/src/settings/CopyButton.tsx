import { useState, type ReactElement } from 'react';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import { SETTINGS_COPY } from './settings-copy';

type Clipboard = { writeText: (text: string) => Promise<void> };

/** Copies `value`; says "Copied" on success and "Copy failed" when the clipboard is unavailable. */
export function CopyButton({
  value,
  label,
  clipboard = globalThis.navigator?.clipboard,
}: {
  value: string;
  label: string;
  clipboard?: Clipboard;
}): ReactElement {
  const copy = SETTINGS_COPY[useFrameLanguage()].copy;
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const handleCopy = async () => {
    try {
      if (!clipboard) throw new Error('Clipboard unavailable');
      await clipboard.writeText(value);
      setState('copied');
    } catch (err) {
      console.warn('[settings] copy failed', err);
      setState('failed');
    }
  };

  return (
    <Button
      icon={state === 'copied' ? 'check' : 'copy'}
      label={copy[state]}
      variant="ghost"
      aria-label={label}
      onClick={() => void handleCopy()}
    />
  );
}
