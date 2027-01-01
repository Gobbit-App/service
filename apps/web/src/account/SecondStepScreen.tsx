import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { isApiError } from '../api/api-error';
import { api } from '../api/client';
import { useOnline } from '../api/offline';
import { secondStepOfferQuery, timed } from '../api/second-step';
import { decksQuery } from '../api/queries';
import { postSignInTarget, safeNext } from '../api/session-redirect';
import { followHandoff, handoffUrl } from '../app/handoff';
import { getDeckHost, mainUrl } from '../app/host';
import { getPasskey, passkeysSupported } from '../lib/passkey';
import { SETTINGS_COPY } from '../settings/settings-copy';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { useNavigateHref } from '../ui/NavLink';
import { ErrorState, LoadingState } from '../ui/StatusViews';

const FAILED = "Couldn't do that. Try again.";

/** Forgets the refusals the pending session collected; data already on the device stays. */
function clearErrors(queryClient: QueryClient) {
  const failed = queryClient.getQueryCache().findAll({ predicate: (q) => !!q.state.error });
  for (const query of failed) {
    if (query.state.data !== undefined) {
      query.setState({ status: 'success', error: null, isInvalidated: true });
    }
  }
  void queryClient.resetQueries({
    predicate: (q) => !!q.state.error && q.state.data === undefined,
  });
}

function problemText(error: unknown, refused: string): string {
  if (!isApiError(error)) return FAILED;
  if (error.status === 429) {
    const at = new Date(Number(error.problem?.retryAt));
    return `Too many tries. Try again after ${at.toLocaleTimeString(undefined, { timeStyle: 'short' })}.`;
  }
  return error.status === 422 || error.status === 400 ? refused : FAILED;
}

/** The same screen on the main address, which then hands back to the deck's domain. */
function mainAddressHref(slug: string, next: unknown, notFresh: boolean): string {
  const safe = safeNext(next);
  const query = new URLSearchParams({
    deck: slug,
    ...(safe && { next: safe }),
    ...(notFresh && { reason: 'not_fresh' }),
  });
  return mainUrl(`/second-step?${query}`);
}

/** D731: the second step of a sign-in, also asked again before a sensitive change. */
export function SecondStepScreen({
  deck,
  next,
  notFresh,
  signOut,
}: {
  /** The deck whose domain sent the person here, to go back to; `next` is then a path there. */
  deck?: string | undefined;
  next: unknown;
  /** Opened by a change that needs a recent pass. */
  notFresh: boolean;
  signOut: () => void;
}): ReactElement {
  const navigate = useNavigateHref();
  const queryClient = useQueryClient();
  const offline = useOnline() ? null : SETTINGS_COPY.en.offline;
  const offer = useQuery(secondStepOfferQuery());
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();

  const host = getDeckHost();
  const passed = async () => {
    clearErrors(queryClient);
    if (!deck || host) {
      navigate(postSignInTarget(next), { replace: true });
      return;
    }
    // The address to fall back on comes from the API, never from the link.
    const decks = await queryClient.fetchQuery(decksQuery()).catch(() => []);
    const back = decks.find((d) => d.slug === deck);
    const url = back && handoffUrl(back);
    if (url) followHandoff(back, url, safeNext(next) ?? undefined);
    else navigate('/', { replace: true });
  };
  const sendCode = useMutation({
    mutationFn: () =>
      timed(
        api.POST('/auth/second-step', {
          body: { code: code.trim(), ...(remember && { remember }) },
        }),
      ),
    onSuccess: passed,
    onError: () => {
      field.current?.focus();
      field.current?.select();
    },
    gcTime: 0,
  });
  const sendPasskey = useMutation({
    mutationFn: async () => {
      const options = await timed(api.POST('/auth/second-step/passkey-options'));
      const credential = (await getPasskey(options)) as { id: string };
      return timed(
        api.POST('/auth/second-step/passkey', {
          body: { credential, ...(remember && { remember }) },
        }),
      );
    },
    onSuccess: passed,
    gcTime: 0,
  });
  const busy = sendCode.isPending || sendPasskey.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (offline || busy || !code.trim()) return;
    sendPasskey.reset();
    sendCode.mutate();
  };

  const codeError =
    sendCode.error &&
    problemText(sendCode.error, "That code didn't work. Check your phone's clock too.");
  // A prompt the person closed is not a failure.
  const cancelled = ['NotAllowedError', 'AbortError'].includes(sendPasskey.error?.name ?? '');
  const passkeyError =
    sendPasskey.error && !cancelled
      ? problemText(sendPasskey.error, "That passkey didn't work.")
      : null;
  const hasPasskey = !!offer.data?.passkey && passkeysSupported();
  // A passkey belongs to the main address (FR-026).
  const usePasskey = hasPasskey && !host;
  const viaMain = hasPasskey && host;
  // The code is the main action only when no passkey is offered above it.
  const codeIsPrimary = !hasPasskey || (!!host && !!offer.data?.app);

  return (
    <main className="page page--narrow">
      <h1>Second step</h1>
      <div className="sign-in-form">
        {offer.isPending ? (
          <LoadingState />
        ) : !offer.data ? (
          <ErrorState
            message={offline ?? "Couldn't load this page."}
            onRetry={() => void offer.refetch()}
          />
        ) : (
          <>
            {notFresh && <p className="lead">Confirm it's you to make this change.</p>}
            {usePasskey && (
              <div className="sign-in__alternatives">
                <Button
                  icon="key"
                  label="Use a passkey"
                  disabled={busy}
                  disabledReason={offline}
                  onClick={() => {
                    sendCode.reset();
                    sendPasskey.mutate();
                  }}
                />
              </div>
            )}
            {viaMain && (
              <>
                <p className="muted">Passkeys work only on the main address.</p>
                <div className="sign-in__alternatives">
                  {offline ? (
                    <Button
                      icon="forward"
                      label="Continue on the main address"
                      disabledReason={offline}
                    />
                  ) : (
                    <ButtonLink
                      document
                      icon="forward"
                      label="Continue on the main address"
                      variant={codeIsPrimary ? 'ghost' : 'primary'}
                      href={mainAddressHref(viaMain.slug, next, notFresh)}
                    />
                  )}
                </div>
              </>
            )}
            {passkeyError && (
              <p className="form-error" role="alert">
                {passkeyError}
              </p>
            )}
            <form className="sign-in-form" onSubmit={submit}>
              <div className="field">
                <label htmlFor={id}>
                  {offer.data.app ? 'Code from your app or a recovery code' : 'Recovery code'}
                </label>
                <input
                  ref={field}
                  id={id}
                  value={code}
                  onChange={(event) => setCode(event.currentTarget.value)}
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  spellCheck={false}
                  dir="ltr"
                  aria-invalid={codeError ? true : undefined}
                  aria-describedby={codeError ? `${id}-error` : undefined}
                />
                {codeError && (
                  <p id={`${id}-error`} className="field__error" role="alert">
                    {codeError}
                  </p>
                )}
              </div>
              <Button
                type="submit"
                icon="check"
                label="Continue"
                variant={codeIsPrimary ? 'primary' : 'ghost'}
                disabled={busy}
                disabledReason={offline}
              />
            </form>
            <div className="field">
              <label className="switch">
                <input
                  type="checkbox"
                  role="switch"
                  checked={remember}
                  aria-describedby={`${id}-remember`}
                  onChange={(event) => setRemember(event.target.checked)}
                />
                <span>Remember this device for 14 days</span>
              </label>
              <div id={`${id}-remember`} className="muted">
                Only on a device that is yours.
              </div>
            </div>
          </>
        )}
        <p className="muted">Lost your device? Use a recovery code.</p>
        <Button icon="sign-out" label="Sign out" variant="link" onClick={signOut} />
      </div>
    </main>
  );
}
