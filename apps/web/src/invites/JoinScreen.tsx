import { Fragment, useState, type ReactElement, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InvitePreview } from '@gobbit/shared';
import { ROLE_COPY } from '@gobbit/shared/authz';
import { frameOf, type Language } from '@gobbit/shared/i18n';
import { isApiError } from '../api/api-error';
import { api, unwrap } from '../api/client';
import { configQuery, meQuery } from '../api/queries';
import { queryKeys } from '../api/query-keys';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { useNavigateHref } from '../ui/NavLink';
import { SignInForm } from '../ui/SignInForm';
import { SIGN_IN_COPY } from '../ui/sign-in-copy';
import { JOIN_COPY } from './join-copy';

const GONE_COPY = {
  used: 'This invite has already been used.',
  revoked: 'This invite was revoked.',
  expired: 'This invite has expired.',
  invalid: 'This invite is no longer valid.',
} as const;

/** Fills `{key}` markers in a copy sentence; names go in `<bdi>` in Hebrew so they keep their own direction (D498). */
function fill(template: string, parts: Record<string, ReactNode>): ReactNode[] {
  return template
    .split(/(\{\w+\})/)
    .map((piece, i) => <Fragment key={i}>{parts[piece.slice(1, -1)] ?? piece}</Fragment>);
}

/** D470/D471: what an invite link offers; signed out, Join reveals the sign-in form. */
export function JoinScreen({
  token,
  forgetDevice,
}: {
  token: string;
  /** 065: given by the route; offers password sign-in on the invite. */
  forgetDevice?: () => Promise<void>;
}): ReactElement {
  const navigate = useNavigateHref();
  const qc = useQueryClient();
  const preview = useQuery({
    queryKey: queryKeys.invitePreview(token),
    queryFn: ({ signal }): Promise<InvitePreview> =>
      unwrap(api.GET('/invites/preview', { params: { query: { t: token } }, signal })),
    retry: false,
  });
  const me = useQuery({ ...meQuery(), retry: false });
  const google = useQuery(configQuery()).data?.auth.google;
  const [askEmail, setAskEmail] = useState(false);
  const [memberOf, setMemberOf] = useState<string | null>(null);
  const accept = useMutation({
    mutationFn: () => unwrap(api.POST('/invite-links/accept', { body: { token } })),
    onSuccess: async ({ deck }) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.me }),
        qc.invalidateQueries({ queryKey: queryKeys.decks }),
      ]);
      navigate(`/d/${deck.slug}`);
    },
    onError: (error) => {
      const deck = isApiError(error) ? error.problem?.deck : null;
      if (isApiError(error) && error.status === 409 && deck && typeof deck === 'object') {
        setMemberOf((deck as { slug: string }).slug);
      } else if (isApiError(error) && error.status === 409) {
        void preview.refetch();
      }
    },
  });

  const password = forgetDevice && {
    forgetDevice,
    // Same address, so nothing remounts: ask again who is signed in.
    onSignedIn: () => {
      setAskEmail(false);
      void me.refetch();
    },
  };

  const requestLink = async (email: string, invite?: string, setPassword?: boolean) => {
    await unwrap(
      api.POST('/auth/magic-link', {
        body: {
          email,
          ...(invite ? { invite } : {}),
          ...(setPassword ? { setPassword: true as const } : {}),
        },
      }),
    );
  };

  const language: Language =
    (preview.data && preview.data.state === 'waiting' ? preview.data.language : null) ?? 'en';
  const copy = JOIN_COPY[language];
  const he = language === 'he';
  const name = (s?: string): ReactNode => (he ? <bdi>{s}</bdi> : s);

  let body: ReactElement;
  if (preview.isPending) {
    body = <p role="status">Loading…</p>;
  } else if (!preview.data) {
    body = <h1>We couldn't open this invite</h1>;
  } else if (memberOf) {
    body = (
      <>
        <h1>{copy.alreadyIn}</h1>
        <ButtonLink href={`/d/${memberOf}`} icon="forward" label={copy.openDeck} />
      </>
    );
  } else if (preview.data.state !== 'waiting') {
    body = (
      <>
        <h1>Invite unavailable</h1>
        <p>{GONE_COPY[preview.data.state]}</p>
      </>
    );
  } else {
    const { deckName, inviterName, role } = preview.data;
    const roleLabel = role ? ROLE_COPY[language].labels[role].label : copy.aMember;
    const signedIn = me.isSuccess;
    body = (
      <>
        <h1>{name(deckName)}</h1>
        <p>{fill(copy.invitedAs, { inviter: name(inviterName), role: roleLabel })}</p>
        {signedIn && (
          <p className="lead">{fill(copy.signedInAs, { name: name(me.data.user.displayName) })}</p>
        )}
        {accept.isError && !memberOf && (
          <p className="form-error" role="alert">
            {copy.joinFailed}
          </p>
        )}
        {me.isPending ? null : signedIn ? (
          <Button
            icon="check"
            label={copy.join}
            disabled={accept.isPending}
            onClick={() => accept.mutate()}
          />
        ) : askEmail ? (
          <SignInForm
            onSubmit={requestLink}
            invite={token}
            copy={SIGN_IN_COPY[language]}
            {...(password ? { password } : {})}
            {...(google
              ? { googleHref: `/api/auth/google/start?${new URLSearchParams({ invite: token })}` }
              : {})}
          />
        ) : (
          <Button icon="check" label={copy.join} onClick={() => setAskEmail(true)} />
        )}
      </>
    );
  }

  return (
    <main
      className="page page--narrow"
      {...(he ? { lang: frameOf(language).lang, dir: frameOf(language).dir } : {})}
    >
      <section className="error-state">{body}</section>
    </main>
  );
}
