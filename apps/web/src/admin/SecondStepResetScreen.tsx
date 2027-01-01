import { useMutation } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { isApiError, isNotSetUp } from '../api/api-error';
import { api, unwrap } from '../api/client';
import { useOnline } from '../api/offline';
import { GENERIC_SAVE_ERROR, problemMessages } from '../api/problem-messages';
import { SecondStepNeeded } from '../settings/SecondStepNeeded';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { Sheet } from '../ui/sheet/Sheet';

const errorLines = (error: unknown): string[] =>
  isApiError(error) && error.problem?.type === '/problems/nothing-to-reset'
    ? ['No second step to reset for that address.']
    : problemMessages(error).map((m) =>
        // The generic line talks about saving a card.
        m === GENERIC_SAVE_ERROR
          ? "Couldn't reset the second step. Check your connection and try again."
          : m,
      );

/** 072: the platform admin removes the second step of a person who lost it; a sheet confirms. */
export function SecondStepResetScreen(): ReactElement {
  const online = useOnline();
  const fieldId = useId();
  const titleId = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  const [email, setEmail] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const reset = useMutation({
    mutationFn: (address: string): Promise<void> =>
      unwrap(api.POST('/admin/second-step-reset', { body: { email: address } })),
    onSuccess: () => setEmail(''),
  });
  const offline = online ? null : 'Needs a connection';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!reset.isPending && email.trim()) setAsking(email.trim());
  };

  return (
    <section className="waitlist-admin" aria-labelledby="second-step-reset-title">
      <h2 id="second-step-reset-title">Reset a second step</h2>
      {isNotSetUp(reset.error) ? (
        <SecondStepNeeded />
      ) : (
        <form
          className="card-editor admin-form second-step-reset"
          onSubmit={submit}
          aria-labelledby="second-step-reset-title"
        >
          <label htmlFor={fieldId}>Email address</label>
          <input
            id={fieldId}
            type="email"
            autoComplete="off"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.currentTarget.value);
              if (!reset.isPending) reset.reset();
            }}
          />
          <Button
            type="submit"
            icon="refresh"
            label="Reset"
            aria-label="Reset second step"
            disabled={!email.trim() || reset.isPending}
            disabledReason={offline}
          />
          {reset.isSuccess && (
            <p className="muted" role="status">
              The second step of <bdi>{reset.variables}</bdi> was reset.
            </p>
          )}
          {reset.error && (
            <div className="form-error" role="alert">
              {errorLines(reset.error).map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
          )}
        </form>
      )}
      {asking && (
        <Sheet labelledBy={titleId} onClose={() => setAsking(null)} initialFocus={keepRef}>
          <h2 id={titleId} className="sheet__title">
            Reset the second step?
          </h2>
          <p className="sheet__text">
            The second step of <bdi>{asking}</bdi> is removed and they are signed out everywhere.
            Check who is asking before you reset it.
          </p>
          <ButtonRow className="sheet__actions">
            <Button
              ref={keepRef}
              icon="close"
              label="Keep"
              variant="ghost"
              onClick={() => setAsking(null)}
            />
            <Button
              icon="refresh"
              label="Reset"
              variant="danger"
              disabledReason={offline}
              onClick={() => {
                reset.mutate(asking);
                setAsking(null);
              }}
            />
          </ButtonRow>
        </Sheet>
      )}
    </section>
  );
}
