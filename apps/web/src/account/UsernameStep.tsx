import { useState, type FormEvent, type ReactElement } from 'react';
import { isApiError } from '../api/api-error';
import { api, unwrap } from '../api/client';
import { TextInput } from '../editor/fields/TextInput';
import { usernameMessage, useUsernameCheck } from '../profile/use-username-check';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';

/** D655: a new person's optional username, saved through the profile route. */
export function UsernameStep({ onDone }: { onDone: () => void }): ReactElement {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const check = useUsernameCheck(value, null);
  const username = value.trim();

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setFailed(false);
    try {
      await unwrap(api.PATCH('/me/profile', { body: { username } }));
    } catch (err) {
      const errors = isApiError(err) && err.status === 422 ? err.problem?.errors : null;
      const own = Array.isArray(errors)
        ? (errors as { path?: unknown; message?: unknown }[]).find((x) => x.path === 'username')
        : undefined;
      if (typeof own?.message === 'string') setRefusal(usernameMessage(own.message));
      else setFailed(true);
      setSaving(false);
      return;
    }
    onDone();
  };

  const error =
    refusal ?? (check.status === 'unavailable' ? usernameMessage(check.reason) : undefined);

  return (
    <main className="page page--narrow">
      <h1>Choose a username</h1>
      <p className="lead">Your password is set and you're signed in.</p>
      <form className="sign-in-form" noValidate onSubmit={handleSubmit}>
        <TextInput
          label="Username"
          value={value}
          onChange={(v) => {
            setValue(v);
            setRefusal(null);
          }}
          {...(error ? { error } : {})}
          hint={
            <span role="status">
              {check.status === 'checking'
                ? 'Checking…'
                : check.status === 'available'
                  ? 'Available'
                  : ''}
            </span>
          }
        />
        <ButtonRow>
          <Button type="submit" icon="check" label="Save" disabled={!username || saving} />
          <Button icon="forward" label="Skip" variant="ghost" onClick={onDone} />
        </ButtonRow>
      </form>
      {failed && (
        <p className="form-error" role="alert">
          Couldn't save the username. Try again, or skip.
        </p>
      )}
    </main>
  );
}
