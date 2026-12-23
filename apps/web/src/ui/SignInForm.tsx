import { useState, type ComponentProps, type ReactElement } from 'react';
import { isApiError } from '../api/api-error';
import { getDeckHost } from '../app/host';
import { Button } from './buttons/Button';
import { ButtonLink } from './buttons/ButtonLink';
import { PasswordSignInForm } from './PasswordSignInForm';
import { SIGN_IN_COPY, type SignInCopy } from './sign-in-copy';

type State =
  | { step: 'idle' }
  | { step: 'sending' }
  | { step: 'sent'; email: string }
  | { step: 'error'; message: string };

/** Sign-in form for email authentication. */
export function SignInForm({
  onSubmit,
  invite,
  copy = SIGN_IN_COPY.en,
  googleHref,
  password,
}: {
  onSubmit: (email: string, invite?: string) => Promise<void>;
  /** 052: invite-link token, sent with the address so the mail lands on the invite. */
  invite?: string;
  /** 054: language of the deck the person arrived through; English by default. */
  copy?: SignInCopy;
  /** 058: where "Continue with Google" goes; absent when Google sign-in is off. */
  googleHref?: string;
  /** 065: offers "Use a password" (main address only). */
  password?: Pick<ComponentProps<typeof PasswordSignInForm>, 'forgetDevice' | 'onSignedIn'>;
}): ReactElement {
  const [state, setState] = useState<State>({ step: 'idle' });
  const [emailInput, setEmailInput] = useState('');
  const [usePassword, setUsePassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedEmail = emailInput.trim();

    setState({ step: 'sending' });
    try {
      await (invite ? onSubmit(trimmedEmail, invite) : onSubmit(trimmedEmail));
      setState({ step: 'sent', email: trimmedEmail });
    } catch (error) {
      let message = copy.failed;
      if (isApiError(error) && error.status === 429) {
        message = copy.tooMany;
      }
      setState({ step: 'error', message });
    }
  };

  const handleReset = () => {
    setState({ step: 'idle' });
    setEmailInput('');
  };

  if (state.step === 'sent') {
    const [before = '', after = ''] = copy.sentBody.split('{email}');
    return (
      <div className="sign-in-sent" role="status">
        <h2>{copy.sentTitle}</h2>
        <p>
          {before}
          <strong>{state.email}</strong>
          {after}
        </p>
        <Button icon="back" label={copy.reset} variant="ghost" onClick={handleReset} />
      </div>
    );
  }

  const isSending = state.step === 'sending';
  const errorMessage = state.step === 'error' ? state.message : null;
  const mainHost = !getDeckHost();
  const google = googleHref && mainHost && (
    <ButtonLink document variant="ghost" href={googleHref} icon="user" label={copy.google} />
  );

  if (usePassword && password) {
    return (
      <PasswordSignInForm {...password} copy={copy} onBack={() => setUsePassword(false)}>
        {google}
      </PasswordSignInForm>
    );
  }

  const offerPassword = password && mainHost;

  return (
    <>
      <form className="sign-in-form" onSubmit={handleSubmit}>
        <label htmlFor="email-input">{copy.email}</label>
        <input
          id="email-input"
          type="email"
          name="email"
          autoComplete="email"
          required
          value={emailInput}
          onChange={(e) => setEmailInput(e.currentTarget.value)}
        />
        <Button
          type="submit"
          icon="send"
          label={isSending ? copy.sending : copy.send}
          disabled={isSending}
        />
      </form>
      {errorMessage && (
        <p className="form-error" role="alert">
          {errorMessage}
        </p>
      )}
      {(offerPassword || google) && (
        <div className="sign-in__alternatives">
          {offerPassword && (
            <Button
              icon="key"
              label={copy.usePassword}
              variant="ghost"
              onClick={() => {
                setState({ step: 'idle' });
                setUsePassword(true);
              }}
            />
          )}
          {google}
        </div>
      )}
    </>
  );
}
