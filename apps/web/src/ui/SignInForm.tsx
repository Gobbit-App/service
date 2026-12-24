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
  /** `setPassword` (065): mail a password link instead of a sign-in link. */
  onSubmit: (email: string, invite?: string, setPassword?: boolean) => Promise<void>;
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
  /** 065: the mail form, the password form, or the mail form asking for a password link. */
  const [view, setView] = useState<'link' | 'password' | 'set'>('link');
  const setting = view === 'set';

  const show = (next: typeof view) => {
    setState({ step: 'idle' });
    setView(next);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedEmail = emailInput.trim();

    setState({ step: 'sending' });
    try {
      await (setting
        ? onSubmit(trimmedEmail, invite, true)
        : invite
          ? onSubmit(trimmedEmail, invite)
          : onSubmit(trimmedEmail));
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
    const [before = '', after = ''] = (setting ? copy.passwordSentBody : copy.sentBody).split(
      '{email}',
    );
    return (
      <div className="sign-in">
        <div className="sign-in-sent" role="status">
          <h2>{copy.sentTitle}</h2>
          <p>
            {before}
            <strong>{state.email}</strong>
            {after}
          </p>
          <Button icon="back" label={copy.reset} variant="ghost" onClick={handleReset} />
        </div>
      </div>
    );
  }

  const isSending = state.step === 'sending';
  const errorMessage = state.step === 'error' ? state.message : null;
  const mainHost = !getDeckHost();
  const google = googleHref && mainHost && (
    <ButtonLink document variant="ghost" href={googleHref} icon="user" label={copy.google} />
  );

  if (view === 'password' && password) {
    return (
      <div className="sign-in">
        <PasswordSignInForm
          {...password}
          copy={copy}
          onBack={() => show('link')}
          onSetPassword={() => show('set')}
        >
          {google}
        </PasswordSignInForm>
      </div>
    );
  }

  const offerPassword = password && mainHost;
  const extra = setting ? null : google;

  return (
    <div className="sign-in">
      <form className="sign-in-form" onSubmit={handleSubmit}>
        <div className="field">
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
        </div>
        <Button
          type="submit"
          icon="send"
          label={isSending ? copy.sending : setting ? copy.sendPassword : copy.send}
          disabled={isSending}
        />
      </form>
      {errorMessage && (
        <p className="form-error" role="alert">
          {errorMessage}
        </p>
      )}
      {(offerPassword || extra) && (
        <div className="sign-in__alternatives">
          {extra}
          {offerPassword && (
            <Button
              icon="key"
              label={copy.usePassword}
              variant="link"
              onClick={() => show('password')}
            />
          )}
        </div>
      )}
    </div>
  );
}
