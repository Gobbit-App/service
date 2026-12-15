import type { ReactElement, ReactNode } from 'react';
import { Button } from './buttons/Button';
import { IconButton } from './buttons/IconButton';
import { useFrameLanguage } from '../i18n/reader-frame';
import { UI_COPY } from './ui-copy';

/** Banner shown when offline. */
export function OfflineBanner({ visible }: { visible: boolean }): ReactElement | null {
  const copy = UI_COPY[useFrameLanguage()];
  if (!visible) return null;
  return (
    <div className="offline-banner" role="status">
      {copy.offline}
    </div>
  );
}

/** Empty state with title, optional body and action. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}): ReactElement {
  return (
    <section className="empty-state">
      <h2 className="empty-state__title">{title}</h2>
      {children && <div className="empty-state__body">{children}</div>}
      {action && <div className="empty-state__action">{action}</div>}
    </section>
  );
}

/** Error state with alert role and optional retry button. */
export function ErrorState({
  title,
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}): ReactElement {
  const copy = UI_COPY[useFrameLanguage()];
  return (
    <section className="error-state" role="alert">
      <h2>{title ?? copy.somethingWrong}</h2>
      <p>{message}</p>
      {onRetry && <Button icon="refresh" label={copy.tryAgain} onClick={onRetry} />}
    </section>
  );
}

/** Prompt to reload when a new version is available. */
export function UpdatePrompt({
  visible,
  onUpdate,
  onDismiss,
}: {
  visible: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}): ReactElement | null {
  const copy = UI_COPY[useFrameLanguage()];
  if (!visible) return null;
  return (
    <div className="update-prompt" role="status">
      <span className="update-prompt__text">{copy.updateReady}</span>
      <Button
        icon="refresh"
        label={copy.reload}
        className="update-prompt__reload"
        onClick={onUpdate}
      />
      <IconButton icon="close" label={copy.later} onClick={onDismiss} />
    </div>
  );
}

/** Loading indicator with optional label. */
export function LoadingState({ label }: { label?: string }): ReactElement {
  const copy = UI_COPY[useFrameLanguage()];
  return (
    <p className="loading-state" role="status">
      {label ?? copy.loading}
    </p>
  );
}
