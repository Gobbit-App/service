import { createFileRoute } from '@tanstack/react-router';
import { frameOf } from '@gobbit/shared/i18n';
import { getDeckHost } from '../app/host';
import { authErrorHostCopy } from '../lib/auth-error-host-copy';
import { authErrorCopy, parseReason, type AuthErrorReason } from '../lib/auth-error-copy';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { ButtonRow } from '../ui/buttons/ButtonRow';

/** Where the API's magic-link callback sends a failed sign-in (`?reason=`). */
export const Route = createFileRoute('/auth/error')({
  validateSearch: (search: Record<string, unknown>): { reason: AuthErrorReason } => ({
    reason: parseReason(search.reason),
  }),
  component: AuthError,
});

function AuthError() {
  const { reason } = Route.useSearch();
  const host = getDeckHost();
  const copy = host ? authErrorHostCopy(reason, host.language) : authErrorCopy(reason);
  const tryAgain = host ? authErrorHostCopy(reason, host.language).tryAgain : 'Try again';
  return (
    <main
      className="page page--narrow"
      {...(host?.language === 'he'
        ? { lang: frameOf(host.language).lang, dir: frameOf(host.language).dir }
        : {})}
    >
      <section className="error-state" role="alert">
        <h1>{copy.title}</h1>
        <p>{copy.body}</p>
        {!host && (reason === 'closed' || reason === 'invite_gone' || reason === 'replaced') ? (
          <ButtonRow>
            {/* D226: the landing page is API-rendered, so this is a page load, not an app route. */}
            <ButtonLink href="/welcome" icon="plus" label="Join the waitlist" document />
            <ButtonLink href="/sign-in" icon="send" label={tryAgain} variant="ghost" />
          </ButtonRow>
        ) : (
          <ButtonLink href="/sign-in" icon="send" label={tryAgain} />
        )}
      </section>
    </main>
  );
}
