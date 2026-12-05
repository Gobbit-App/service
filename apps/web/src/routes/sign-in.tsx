import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { api, unwrap } from '../api/client';
import { configQuery } from '../api/queries';
import { safeNext } from '../api/session-redirect';
import { SignInForm } from '../ui/SignInForm';

export const Route = createFileRoute('/sign-in')({
  validateSearch: (search: Record<string, unknown>): { next?: string } => {
    const next = safeNext(search.next);
    return next ? { next } : {};
  },
  component: SignIn,
});

function SignIn() {
  const { next } = Route.useSearch();
  const google = useQuery(configQuery()).data?.auth.google;
  const googleHref = google
    ? `/api/auth/google/start${next ? `?${new URLSearchParams({ next })}` : ''}`
    : undefined;

  /** D66: `next` rides in the magic link, so the email lands the user where they were. */
  const requestLink = async (email: string) => {
    await unwrap(api.POST('/auth/magic-link', { body: { email, ...(next ? { next } : {}) } }));
  };

  return (
    <main className="page page--narrow">
      <h1 className="brand">
        {/* D321: decorative, so the heading's accessible name stays "Gobbit". */}
        <img className="brand__logo" src="/icons/logo.svg" alt="" width="48" height="48" />
        Gobbit
      </h1>
      <p className="lead">Your family's deck of useful gobbits.</p>
      <SignInForm onSubmit={requestLink} {...(googleHref ? { googleHref } : {})} />
      {/* D226: a plain anchor; /welcome is API-rendered, outside the SPA. */}
      <p className="sign-in__join">
        New here? <a href="/welcome">Join the waitlist</a>
      </p>
    </main>
  );
}
