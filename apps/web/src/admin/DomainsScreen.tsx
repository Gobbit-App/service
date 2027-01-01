import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent, type ReactElement } from 'react';
import type { AdminDomain } from '@gobbit/shared/deck-domain';
import { isApiError, isNotSetUp } from '../api/api-error';
import { isNetworkError } from '../api/network-state';
import { useOnline } from '../api/offline';
import { problemMessages } from '../api/problem-messages';
import { relativeTime } from '../lib/relative-time';
import { SecondStepNeeded } from '../settings/SecondStepNeeded';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { Sheet } from '../ui/sheet/Sheet';
import { EmptyState, ErrorState, LoadingState } from '../ui/StatusViews';
import { domainsQuery, useDomainActions, useDomainDecks } from './domains-queries';

const STATUS_LABELS: Readonly<Record<AdminDomain['status'], string>> = {
  pending: 'Pending',
  active: 'Active',
  failed: 'Failed',
};

/** The 422 `reason` values of `POST /admin/domains` in the screen's own words. */
const REFUSAL_COPY: Readonly<Record<string, string>> = {
  not_ready: 'Cloudflare hasn’t validated this domain yet. Try again in a few minutes.',
  not_failed: 'This domain isn’t failed.',
  personal_deck: 'A personal deck can’t have a domain.',
  apex: 'Use a subdomain such as recipes.example.com, not the bare domain.',
  invalid_hostname: 'That isn’t a valid hostname.',
  main_domain: 'That is Gobbit’s own domain.',
  hostname_taken: 'That hostname is already taken by another deck.',
  deck_has_domain: 'This deck already has a domain. Remove it first.',
  deck_not_found: 'That deck wasn’t found.',
  not_configured: 'Cloudflare isn’t configured on this server.',
  provider_error: 'Cloudflare refused the hostname. Try again in a moment.',
};

function errorLines(err: unknown): string[] {
  const reason = isApiError(err) ? err.problem?.reason : undefined;
  const copy = typeof reason === 'string' ? REFUSAL_COPY[reason] : undefined;
  return copy ? [copy] : problemMessages(err);
}

function ErrorLines({ error }: { error: unknown }): ReactElement | null {
  if (!error) return null;
  return (
    <div className="form-error" role="alert">
      {errorLines(error).map((m) => (
        <p key={m}>{m}</p>
      ))}
    </div>
  );
}

/** 062: one domain — status, the CNAME to set, "Check now" and "Remove" (which confirms in a sheet). */
function DomainRow({
  domain,
  cnameTarget,
  now,
  online,
}: {
  domain: AdminDomain;
  cnameTarget: string | null;
  now: Date;
  online: boolean;
}): ReactElement {
  const titleId = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  const { check, restore, remove } = useDomainActions();
  const [confirm, setConfirm] = useState(false);
  const busy = check.isPending || restore.isPending || remove.isPending;
  const offline = online ? null : 'Needs a connection';

  return (
    <li className="admin-list__item waitlist-row">
      <div className="waitlist-row__who">
        <strong className="waitlist-row__email">
          <bdi>{domain.hostname}</bdi>
        </strong>
        <span className="muted">
          <bdi>{domain.deck.name}</bdi> · {STATUS_LABELS[domain.status]} since{' '}
          {relativeTime(new Date(domain.statusChangedAt), now)}
        </span>
        {domain.status !== 'active' && cnameTarget && (
          <span className="muted">
            Point a CNAME for {domain.hostname} at {cnameTarget}.
          </span>
        )}
      </div>
      <ButtonRow>
        {domain.status === 'failed' && (
          <Button
            icon="refresh"
            label="Restore"
            aria-label={`Restore ${domain.hostname}`}
            variant="ghost"
            disabled={busy}
            disabledReason={offline}
            onClick={() => restore.mutate(domain.id)}
          />
        )}
        <Button
          icon="check"
          label="Check now"
          aria-label={`Check ${domain.hostname} now`}
          variant="ghost"
          disabled={busy}
          disabledReason={offline}
          onClick={() => check.mutate(domain.id)}
        />
        <Button
          icon="trash"
          label="Remove"
          aria-label={`Remove ${domain.hostname}`}
          variant="danger"
          disabled={busy}
          disabledReason={offline}
          onClick={() => setConfirm(true)}
        />
      </ButtonRow>
      {confirm && (
        <Sheet labelledBy={titleId} onClose={() => setConfirm(false)} initialFocus={keepRef}>
          <h2 id={titleId} className="sheet__title">
            Remove {domain.hostname}?
          </h2>
          <p className="sheet__text">
            The deck goes back to its Gobbit address and everyone signed in on this domain is signed
            out.
          </p>
          <ButtonRow className="sheet__actions">
            <Button
              ref={keepRef}
              icon="close"
              label="Keep"
              variant="ghost"
              onClick={() => setConfirm(false)}
            />
            <Button
              icon="trash"
              label="Remove domain"
              variant="danger"
              disabled={busy}
              onClick={() => remove.mutate(domain.id, { onSettled: () => setConfirm(false) })}
            />
          </ButtonRow>
        </Sheet>
      )}
      <ErrorLines error={check.error ?? restore.error ?? remove.error} />
    </li>
  );
}

/** 062: assign a domain to a deck; a refusal shows its reason under the form. */
function AssignForm({ online, taken }: { online: boolean; taken: Set<string> }): ReactElement {
  const baseId = useId();
  const decks = useDomainDecks();
  const { assign } = useDomainActions();
  const [deckId, setDeckId] = useState('');
  const [hostname, setHostname] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    assign.mutate(
      { deckId, hostname: hostname.trim() },
      {
        onSuccess: () => {
          setDeckId('');
          setHostname('');
        },
      },
    );
  };

  return (
    <form className="card-editor admin-form" onSubmit={submit} aria-label="Assign a domain">
      <label htmlFor={`${baseId}-deck`}>Deck</label>
      <select
        id={`${baseId}-deck`}
        value={deckId}
        onChange={(e) => setDeckId(e.currentTarget.value)}
      >
        <option value="">Choose a deck</option>
        {decks.data?.data
          ?.filter((d) => !taken.has(d.id))
          .map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
      </select>
      <label htmlFor={`${baseId}-host`}>Hostname</label>
      <input
        id={`${baseId}-host`}
        type="text"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="recipes.example.com"
        value={hostname}
        onChange={(e) => setHostname(e.currentTarget.value)}
      />
      <Button
        type="submit"
        icon="plus"
        label="Assign domain"
        variant="primary"
        disabled={!deckId || !hostname.trim() || assign.isPending}
        disabledReason={online ? null : 'Needs a connection'}
      />
      <ErrorLines error={assign.error} />
    </form>
  );
}

/** 062: the platform admin's custom deck domains, with the form to assign one. */
export function DomainsScreen(): ReactElement {
  const online = useOnline();
  const query = useQuery(domainsQuery());
  const data = query.data;
  const now = new Date();

  return (
    <section className="waitlist-admin" aria-labelledby="domains-title">
      <h2 id="domains-title">Deck domains</h2>
      {query.isPending ? (
        <LoadingState label="Loading the domains…" />
      ) : isNotSetUp(query.error) ? (
        <SecondStepNeeded />
      ) : !data ? (
        <ErrorState
          message={
            isNetworkError(query.error)
              ? "You're offline. This list needs a connection."
              : "Couldn't load the domains."
          }
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          {data.configured ? (
            <AssignForm online={online} taken={new Set(data.domains.map((d) => d.deck.id))} />
          ) : (
            <p className="muted" role="status">
              Cloudflare is not configured on this server, so new domains can’t be assigned.
            </p>
          )}
          {data.domains.length === 0 ? (
            <EmptyState title="No domains">No deck has a custom domain.</EmptyState>
          ) : (
            <ul className="admin-list" aria-label="Domains">
              {data.domains.map((d) => (
                <DomainRow
                  key={d.id}
                  domain={d}
                  cnameTarget={data.cnameTarget}
                  now={now}
                  online={online}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
