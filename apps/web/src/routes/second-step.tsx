import { createFileRoute } from '@tanstack/react-router';
import { SecondStepScreen } from '../account/SecondStepScreen';
import { safeNext } from '../api/session-redirect';
import { useSignOut } from '../app/use-sign-out';

/** D731: where a session that still needs its second step is sent. */
export const Route = createFileRoute('/second-step')({
  validateSearch: (
    search: Record<string, unknown>,
  ): { deck?: string; next?: string; reason?: 'not_fresh' } => {
    const next = safeNext(search.next);
    // The router reads a slug of digits as a number.
    const deck = typeof search.deck === 'number' ? String(search.deck) : search.deck;
    return {
      // First: `safeNext` knows a hand-back by its start.
      ...(typeof deck === 'string' && deck ? { deck } : {}),
      ...(next ? { next } : {}),
      ...(search.reason === 'not_fresh' ? { reason: 'not_fresh' as const } : {}),
    };
  },
  component: SecondStep,
});

function SecondStep() {
  const { deck, next, reason } = Route.useSearch();
  const { signOut } = useSignOut();
  return (
    <SecondStepScreen deck={deck} next={next} notFresh={reason === 'not_fresh'} signOut={signOut} />
  );
}
