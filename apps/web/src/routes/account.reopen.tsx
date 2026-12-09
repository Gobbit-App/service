import { createFileRoute } from '@tanstack/react-router';
import { ReopenScreen } from '../account/ReopenScreen';

/** The page the closed-account mail opens (`?t=`); public, and it posts only on the button. */
export const Route = createFileRoute('/account/reopen')({
  validateSearch: (search: Record<string, unknown>): { t: string } => ({
    t: typeof search.t === 'string' ? search.t.slice(0, 256) : '',
  }),
  component: Reopen,
});

function Reopen() {
  const { t } = Route.useSearch();
  return <ReopenScreen token={t} />;
}
