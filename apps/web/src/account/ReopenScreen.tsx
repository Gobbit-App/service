import type { ReactElement } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../api/api-error';
import { api, unwrap } from '../api/client';
import { queryKeys } from '../api/query-keys';
import { Button } from '../ui/buttons/Button';
import { useNavigateHref } from '../ui/NavLink';

/** The reopen link: one message and one button, never posting on load. */
export function ReopenScreen({ token }: { token: string }): ReactElement {
  const navigate = useNavigateHref();
  const qc = useQueryClient();
  const reopen = useMutation({
    mutationFn: () => unwrap(api.POST('/auth/reopen', { body: { token } })),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.me }),
        qc.invalidateQueries({ queryKey: queryKeys.decks }),
      ]);
      navigate('/');
    },
  });
  const gone = reopen.isError && isApiError(reopen.error) && reopen.error.status === 410;

  return (
    <main className="page page--narrow">
      <section className="error-state">
        {gone ? (
          <>
            <h1>This account no longer exists</h1>
            <p>The link has expired or the account has already been erased.</p>
          </>
        ) : (
          <>
            <h1>Reopen your account</h1>
            <p>Your account is closed. Reopen it to get your decks and cards back.</p>
            {reopen.isError && (
              <p className="form-error" role="alert">
                We couldn't reopen your account. Try again.
              </p>
            )}
            <Button
              icon="check"
              label="Reopen my account"
              disabled={reopen.isPending || !token}
              onClick={() => reopen.mutate()}
            />
          </>
        )}
      </section>
    </main>
  );
}
