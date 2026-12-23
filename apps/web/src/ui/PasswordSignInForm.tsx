import { useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import { isApiError } from '../api/api-error';
import { api, unwrap } from '../api/client';
import type { RouterContext } from '../app/router-context';
import { Button } from './buttons/Button';
import type { SignInCopy } from './sign-in-copy';

/**
 * D656: address or username and password. The password lives in this component's state only:
 * no react-query (nothing to persist, and a 401 here is a refusal, not an ended session).
 */
export function PasswordSignInForm({
  copy,
  forgetDevice,
  onSignedIn,
  onBack,
  onSetPassword,
  children,
}: {
  copy: SignInCopy;
  /** FR-015: runs between a successful sign-in and `onSignedIn`. */
  forgetDevice: RouterContext['forgetDevice'];
  onSignedIn: () => void;
  onBack: () => void;
  onSetPassword: () => void;
  /** Another way in (Google), above "Email me a link instead". */
  children?: ReactNode;
}): ReactElement {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      await unwrap(api.POST('/auth/password/sign-in', { body: { identifier, password } }));
    } catch (err) {
      const status = isApiError(err) ? err.status : 0;
      setError(status === 401 ? copy.refused : status === 429 ? copy.paused : copy.passwordFailed);
      setSending(false);
      return;
    }
    await forgetDevice();
    onSignedIn();
  };

  return (
    <>
      <form className="sign-in-form sign-in-form--password" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="identifier-input">{copy.identifier}</label>
          <input
            id="identifier-input"
            type="text"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={254}
            autoFocus
            value={identifier}
            onChange={(e) => setIdentifier(e.currentTarget.value)}
          />
        </div>
        <div className="field-group">
          <div className="field">
            <label htmlFor="password-input">{copy.password}</label>
            <input
              id="password-input"
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
            />
          </div>
          <Button icon="key" label={copy.setPassword} variant="link" onClick={onSetPassword} />
        </div>
        <Button
          type="submit"
          icon="forward"
          label={sending ? copy.signingIn : copy.signIn}
          disabled={sending}
        />
      </form>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="sign-in__alternatives">
        {children}
        <Button icon="send" label={copy.emailInstead} variant="link" onClick={onBack} />
      </div>
    </>
  );
}
