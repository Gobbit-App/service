import { useState, type FormEvent, type ReactElement } from 'react';
import { PASSWORD_MAX, PASSWORD_MIN, passwordLength } from '@gobbit/shared/password';
import { isApiError } from '../api/api-error';
import { api, unwrap } from '../api/client';
import { postSignInTarget } from '../api/session-redirect';
import type { RouterContext } from '../app/router-context';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { useNavigateHref } from '../ui/NavLink';
import { UsernameStep } from './UsernameStep';

const LENGTH_MESSAGE = `Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`;

/**
 * D648: the address and a new password; nothing is sent before the button. The token and
 * password stay in component state (no react-query, so nothing is cached or persisted).
 */
export function SetPasswordScreen({
  hash,
  forgetDevice,
}: {
  /** `#t=<token>&email=<address>` */
  hash: string;
  forgetDevice: RouterContext['forgetDevice'];
}): ReactElement {
  const navigate = useNavigateHref();
  const link = new URLSearchParams(hash.slice(1));
  const token = link.get('t');
  const email = link.get('email');
  const [password, setPassword] = useState('');
  const [sending, setSending] = useState(false);
  const [gone, setGone] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  /** Set for a new person: where to go after the username step. */
  const [next, setNext] = useState<string | null>(null);

  // Replace: the used link must not be one Back away.
  const leave = (to: string) => navigate(postSignInTarget(to), { replace: true });

  if (next !== null) return <UsernameStep onDone={() => leave(next)} />;

  if (gone || !token || !email) {
    return (
      <main className="page page--narrow">
        <section className="error-state">
          <h1>This link no longer works</h1>
          <p>
            For a new one, go to sign in, choose “Use a password”, then “Set or reset password”.
          </p>
          <ButtonLink href="/sign-in" icon="forward" label="Sign in" />
        </section>
      </main>
    );
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    const length = passwordLength(password);
    if (length < PASSWORD_MIN || length > PASSWORD_MAX) {
      setFieldError(LENGTH_MESSAGE);
      return;
    }
    setFieldError(null);
    setSending(true);
    let result;
    try {
      result = await unwrap(api.POST('/auth/password', { body: { token, email, password } }));
    } catch (err) {
      const status = isApiError(err) ? err.status : 0;
      const errors = status === 400 && isApiError(err) ? err.problem?.errors : null;
      const password400 =
        Array.isArray(errors) && errors.some((x: { path?: string }) => x.path === 'password');
      // Any other 400 means the fragment's token or address is mangled.
      if (status === 410 || (status === 400 && !password400)) setGone(true);
      else if (password400) setFieldError(LENGTH_MESSAGE);
      else if (status === 429) setFormError('Too many tries. Try again later.');
      else setFormError("Couldn't set the password. Check your connection and try again.");
      setSending(false);
      return;
    }
    await forgetDevice();
    if (result.created) setNext(result.next);
    else leave(result.next);
  };

  return (
    <main className="page page--narrow">
      <h1>Set your password</h1>
      <form className="sign-in-form sign-in-form--password" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="set-password-email">Email</label>
          <input
            id="set-password-email"
            type="email"
            name="username"
            autoComplete="username"
            readOnly
            value={email}
          />
        </div>
        <div className="field">
          <label htmlFor="new-password">New password</label>
          {/* No min/maxLength: they count UTF-16 units and silently cut a paste. */}
          <input
            id="new-password"
            type="password"
            name="password"
            autoComplete="new-password"
            required
            autoFocus
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? 'new-password-error' : 'new-password-hint'}
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
          />
          {fieldError ? (
            <p id="new-password-error" className="field__error" role="alert">
              {fieldError}
            </p>
          ) : (
            <div id="new-password-hint" className="field__hint muted">
              {PASSWORD_MIN} to {PASSWORD_MAX} characters
            </div>
          )}
        </div>
        <Button
          type="submit"
          icon="check"
          label={sending ? 'Setting…' : 'Set password'}
          disabled={sending}
        />
      </form>
      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}
    </main>
  );
}
