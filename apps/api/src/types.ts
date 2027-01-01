import type { SessionRow } from '@gobbit/db';
import type { ActorVia } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import type { PlatformAdmin } from './access/platform-admin';

/** A person as read from `users`, with no session behind it. */
export interface UserIdentity {
  id: string;
  accountId: string;
  email: string;
  displayName: string;
}

export interface CurrentUser extends UserIdentity {
  /** D598: set when the session belongs to a custom deck domain. */
  scope?: { deckId: string; domainId: string } | null;
  /** D719: when this session passed the second step. */
  secondStepAt: Date | null;
  /** D719: a confirmed authenticator app or any passkey. */
  hasMethod: boolean;
  stepPassed: boolean;
}

/** How the request presented its session token (D29). */
export type CredentialSource = 'bearer' | 'cookie';

/**
 * D130/D186: the kind of client behind a service action (`actorVias`). `session` covers the web
 * app and API scripts alike (cookie or bearer), `ingest` a proposal made from a share; Phase 13
 * adds `'mcp'` together with a connection id.
 */
export type { ActorVia };

/** D130 (ADR-050): who performs a service action and through which kind of client. */
export interface Actor {
  user: CurrentUser;
  via: ActorVia;
  /** The HTTP request behind the action; decision events correlate on it (ADR-060). */
  requestId?: string;
}

export interface Authenticated {
  user: CurrentUser;
  session: SessionRow;
  via: CredentialSource;
}

export type ResolvedHost =
  | { kind: 'main' }
  | {
      kind: 'deck';
      domainId: string;
      deckId: string;
      slug: string;
      name: string;
      language: Language;
      hostname: string;
      /** Built from the stored hostname and APP_URL's scheme and port, never from the request. */
      origin: string;
    };

export type AppEnv = {
  Variables: {
    requestId: string;
    /** 062 D597: which host answered;  */
    host: ResolvedHost;
    user?: CurrentUser;
    auth?: Authenticated;
    /** D99: an `ing_` bearer on POST /ingest, resolved by the ingest route (never a session). */
    ingestBearer?: string;
    /** 032: set by the `/admin/*` guard once the caller is a platform admin (D234). */
    platformAdmin?: PlatformAdmin;
  };
};
