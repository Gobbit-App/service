import { createFileRoute } from '@tanstack/react-router';
import { SecondStepScreen } from '../account/SecondStepScreen';
import { safeNext } from '../api/session-redirect';
import { useSignOut } from '../app/use-sign-out';

/** D731: where a session that still needs its second step is sent. */
export const Route = createFileRoute('/second-step')({
  validateSearch: (search: Record<string, unknown>): { next?: string; reason?: 'not_fresh' } => {
    const next = safeNext(search.next);
    return {
      ...(next ? { next } : {}),
      ...(search.reason === 'not_fresh' ? { reason: 'not_fresh' as const } : {}),
    };
  },
  component: SecondStep,
});

function SecondStep() {
  const { next, reason } = Route.useSearch();
  const { signOut } = useSignOut();
  return <SecondStepScreen next={next} notFresh={reason === 'not_fresh'} signOut={signOut} />;
}
