import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { api, unwrap } from '../api/client';
import { configQuery } from '../api/queries';
import { getDeckHost, mainUrl } from '../app/host';
import { postSignInTarget, safeNext } from '../api/session-redirect';
import { frameOf } from '@gobbit/shared/i18n';
import { useNavigateHref } from '../ui/NavLink';
import { SignInForm } from '../ui/SignInForm';
import { SIGN_IN_COPY } from '../ui/sign-in-copy';

export const Route = createFileRoute('/sign-in')({
  validateSearch: (search: Record<string, unknown>): { next?: string } => {
    const next = safeNext(search.next);
    return next ? { next } : {};
  },
  component: SignIn,
});

function SignIn() {
  const { next } = Route.useSearch();
  const { forgetDevice } = Route.useRouteContext();
  const navigate = useNavigateHref();
  const host = getDeckHost();
  const google = useQuery(configQuery()).data?.auth.google;
  const googleHref = google
    ? `/api/auth/google/start${next ? `?${new URLSearchParams({ next })}` : ''}`
    : undefined;

  /** D66: `next` rides in the magic link, so the email lands the user where they were. */
  const requestLink = async (email: string, _invite?: string, setPassword?: boolean) => {
    await unwrap(
      api.POST('/auth/magic-link', {
        body: {
          email,
          ...(next ? { next } : {}),
          ...(setPassword ? { setPassword: true as const } : {}),
        },
      }),
    );
  };

  return (
    <main
      className="page page--narrow"
      {...(host?.language === 'he'
        ? { lang: frameOf(host.language).lang, dir: frameOf(host.language).dir }
        : {})}
    >
      <h1 className="brand">
        {/* D321: decorative, so the heading's accessible name stays "Gobbit". */}
        <img className="brand__logo" src="/icons/logo.svg" alt="" width="48" height="48" />
        Gobbit
      </h1>
      {host ? (
        <p className="lead">
          {SIGN_IN_COPY[host.language].hostLead.split('{deck}')[0]}
          <bdi>{host.name}</bdi>
          {SIGN_IN_COPY[host.language].hostLead.split('{deck}')[1]}
        </p>
      ) : (
        <p className="lead">Your deck of useful gobbits.</p>
      )}
      <SignInForm
        onSubmit={requestLink}
        password={{ forgetDevice, onSignedIn: () => navigate(postSignInTarget(next)) }}
        {...(host ? { copy: SIGN_IN_COPY[host.language] } : {})}
        {...(googleHref ? { googleHref } : {})}
      />
      {/* D226: plain anchors; /welcome and /privacy are API-rendered, outside the SPA. */}
      <p className="sign-in__join">
        {!host && (
          <>
            New here? <a href="/welcome">Join the waitlist</a> ·{' '}
          </>
        )}
        <a href={mainUrl('/privacy')}>{SIGN_IN_COPY[host?.language ?? 'en'].privacy}</a>
      </p>
    </main>
  );
}
