import type { DbExecutor } from '@gobbit/db';
import { createInviteLinksRepo } from '../repositories/invite-links.repo';
import { createMagicLinksRepo } from '../repositories/magic-links.repo';
import { createSessionsRepo } from '../repositories/sessions.repo';
import { createDeckDomainsRepo } from '../repositories/deck-domains.repo';
import * as deckDomainChanges from '../repositories/deck-domain-changes.repo';
import { validateHostname } from '../domains/hostname';
import type { CloudflareClient, CustomHostname } from '../domains/cloudflare';
import type { DecisionLogger } from '../lib/decision-event';
import type { DeckDomainChangeInput } from '../repositories/deck-domain-changes.repo';
import type { DeckDomainsRepo } from '../repositories/deck-domains.repo';
import type { SessionsRepo } from '../repositories/sessions.repo';
import type { MagicLinksRepo } from '../repositories/magic-links.repo';
import type { InviteLinksRepo } from '../repositories/invite-links.repo';
import type { DecksRepo } from '../repositories/decks.repo';
import type { DeckDomainRow } from '@gobbit/db';
import type { assignRefusals } from '@gobbit/shared/deck-domain';
import type { DomainDecisions } from './domains.events';

type Status = DeckDomainRow['status'];
type Refusal = (typeof assignRefusals)[number];
type Ctx = { requestId: string; jobId?: never } | { jobId: string; requestId?: never };

export function createDomainsTx(tx: DbExecutor): DomainsTx {
  return {
    domains: createDeckDomainsRepo(tx),
    sessions: createSessionsRepo(tx),
    magicLinks: createMagicLinksRepo(tx),
    inviteLinks: createInviteLinksRepo(tx),
    recordChange: (row) => deckDomainChanges.insert(tx, row),
  };
}

export interface DomainsTx {
  domains: Pick<DeckDomainsRepo, 'insert' | 'updateStatus' | 'delete' | 'setProviderId'>;
  sessions: Pick<SessionsRepo, 'revokeForDomain'>;
  magicLinks: Pick<MagicLinksRepo, 'expireUnusedForDomain'>;
  inviteLinks: Pick<InviteLinksRepo, 'revokeOpenForDeckSince'>;
  recordChange: (row: DeckDomainChangeInput) => Promise<void>;
}

export interface DomainsDeps {
  cloudflare: CloudflareClient | null;
  domains: Pick<
    DeckDomainsRepo,
    'findById' | 'findByDeck' | 'findByHostname' | 'listByStatus' | 'listWithDeck'
  >;
  decks: Pick<DecksRepo, 'findById'>;
  recordedProviderIds: () => Promise<Set<string>>;
  transaction: <T>(fn: (tx: DomainsTx) => Promise<T>) => Promise<T>;
  /** Host of the main domain; a custom hostname may not sit under it. */
  mainHost: string;
  decisions: DecisionLogger<DomainDecisions>;
}

/** D603: Cloudflare's answer decides; null = no change. */
export function nextStatus(current: Status, cf: CustomHostname): Status | null {
  if (current === 'pending') {
    return cf.status === 'active' && cf.sslStatus === 'active' ? 'active' : null;
  }
  if (current === 'active' && ['moved', 'deleted', 'blocked'].includes(cf.status)) return 'failed';
  return null;
}

export function createDomainsService(deps: DomainsDeps) {
  const { cloudflare, domains, decisions } = deps;

  /** D598: everything bearing the domain ends in the caller's transaction; returns the counts. */
  async function endBearing(tx: DomainsTx, row: DeckDomainRow) {
    const at = new Date();
    // only an active domain was ever linked to; failed ones were ended when they failed
    const inviteLinksRevoked =
      row.status === 'active'
        ? await tx.inviteLinks.revokeOpenForDeckSince(row.deckId, row.statusChangedAt, at)
        : 0;
    const ended = await tx.sessions.revokeForDomain(row.id, at);
    return {
      sessionsEnded: ended.sessions,
      devicesForgotten: ended.devices,
      linksExpired: await tx.magicLinks.expireUnusedForDomain(row.id, at),
      inviteLinksRevoked,
    };
  }

  const recordEnded = (
    row: DeckDomainRow,
    reason: 'failed' | 'removed' | 'deck_deleted',
    ended: Awaited<ReturnType<typeof endBearing>>,
    ctx: Ctx,
  ) =>
    decisions.record('domain.sessions_ended', {
      outcome: 'ended',
      reason,
      domainId: row.id,
      deckId: row.deckId,
      ...ended,
      ...ctx,
    });

  async function drop(
    tx: DomainsTx,
    row: DeckDomainRow,
    reason: 'removed' | 'deck_deleted',
    actorId: string | null,
  ) {
    const ended = await endBearing(tx, row);
    await tx.domains.delete(row.id);
    await tx.recordChange({
      deckId: row.deckId,
      domainId: row.id,
      hostname: row.hostname,
      fromStatus: row.status,
      toStatus: null,
      providerId: row.providerId,
      reason,
      actorId,
      ...ended,
    });
    return ended;
  }

  async function check(domainId: string, ctx: Ctx, actorId: string | null = null) {
    const row = await domains.findById(domainId);
    if (!row) return null;
    const unchanged = (reason?: 'provider_error' | 'not_found' | 'not_configured') => {
      decisions.record('domain.check', {
        outcome: reason === 'provider_error' || reason === 'not_configured' ? 'error' : 'unchanged',
        ...(reason ? { reason } : {}),
        domainId,
        ...ctx,
      });
      return row;
    };
    // D615: a failed domain is never polled and never revived by a check.
    if (row.status === 'failed') return unchanged();
    if (!cloudflare) return unchanged('not_configured');

    const res = await cloudflare.get(row.providerId);
    let to: Status | null;
    if (res.ok) to = nextStatus(row.status, res.value);
    else if (res.error === 'not_found') to = row.status === 'active' ? 'failed' : null;
    else return unchanged('provider_error');
    if (!to) return unchanged(res.ok ? undefined : 'not_found');

    let ended: Awaited<ReturnType<typeof endBearing>> | null = null;
    const updated = await deps.transaction(async (tx) => {
      const next = await tx.domains.updateStatus(domainId, to);
      if (next) {
        if (to === 'failed') ended = await endBearing(tx, row);
        await tx.recordChange({
          deckId: row.deckId,
          domainId,
          hostname: row.hostname,
          fromStatus: row.status,
          toStatus: to,
          providerId: row.providerId,
          reason: to === 'active' ? 'activated' : 'failed',
          actorId,
          ...ended,
        });
      }
      return next;
    });
    if (ended) recordEnded(row, 'failed', ended, ctx);
    decisions.record('domain.check', {
      outcome: 'changed',
      reason: undefined,
      domainId,
      fromStatus: row.status,
      toStatus: to,
      ...ctx,
    });
    return updated ?? row;
  }

  return {
    async assign(
      input: { deckId: string; hostname: string },
      actorId: string,
      ctx: Ctx,
    ): Promise<{ ok: true; domain: DeckDomainRow } | { ok: false; reason: Refusal }> {
      const refuse = (reason: Refusal) => {
        decisions.record('domain.assign', {
          outcome: 'refused',
          reason,
          deckId: input.deckId,
          actorId,
          ...ctx,
        });
        return { ok: false, reason } as const;
      };
      if (!cloudflare) return refuse('not_configured');
      const valid = validateHostname(input.hostname, deps.mainHost);
      if (!valid.ok) return refuse(valid.reason);
      const deck = await deps.decks.findById(input.deckId);
      if (!deck) return refuse('deck_not_found');
      if (deck.kind === 'personal') return refuse('personal_deck');
      if (await domains.findByDeck(deck.id)) return refuse('deck_has_domain');
      if (await domains.findByHostname(valid.hostname)) return refuse('hostname_taken');

      const created = await cloudflare.create(valid.hostname);
      if (!created.ok) return refuse('provider_error');
      try {
        const domain = await deps.transaction(async (tx) => {
          const row = await tx.domains.insert({
            deckId: deck.id,
            hostname: valid.hostname,
            providerId: created.value.id,
            assignedBy: actorId,
          });
          await tx.recordChange({
            deckId: deck.id,
            domainId: row.id,
            hostname: row.hostname,
            fromStatus: null,
            toStatus: 'pending',
            providerId: row.providerId,
            reason: 'assigned',
            actorId,
          });
          return row;
        });
        decisions.record('domain.assign', {
          outcome: 'assigned',
          deckId: deck.id,
          domainId: domain.id,
          actorId,
          ...ctx,
        });
        return { ok: true, domain };
      } catch (err) {
        // a lost race on the unique indexes: don't leave the hostname behind at Cloudflare
        await cloudflare.delete(created.value.id);
        throw err;
      }
    },

    check,

    /** D615: only an admin revives a failed domain, and only on Cloudflare's active pair; sessions and links stay ended. */
    async restore(
      domainId: string,
      actorId: string,
      ctx: Ctx,
    ): Promise<
      | { ok: true; domain: DeckDomainRow }
      | { ok: false; reason: 'not_ready' | 'not_failed' | 'provider_error' }
      | null
    > {
      const row = await domains.findById(domainId);
      if (!row) return null;
      const refuse = (reason: 'not_ready' | 'not_failed' | 'provider_error') => {
        decisions.record('domain.restore', {
          outcome: 'refused',
          reason,
          domainId,
          actorId,
          fromStatus: row.status,
          ...ctx,
        });
        return { ok: false, reason } as const;
      };
      if (row.status !== 'failed') return refuse('not_failed');
      if (!cloudflare) return refuse('provider_error');

      let providerId = row.providerId;
      let res = await cloudflare.patch(providerId);
      if (!res.ok && res.error === 'not_found') {
        const created = await cloudflare.create(row.hostname);
        if (!created.ok) return refuse('provider_error');
        providerId = created.value.id;
        // kept even when not ready, so the next Restore PATCHes this hostname instead of re-creating a duplicate
        await deps.transaction((tx) => tx.domains.setProviderId(domainId, providerId));
        res = await cloudflare.get(providerId);
      }
      if (!res.ok) return refuse('provider_error');
      if (res.value.status !== 'active' || res.value.sslStatus !== 'active')
        return refuse('not_ready');

      const domain = await deps.transaction(async (tx) => {
        const next = await tx.domains.updateStatus(domainId, 'active');
        await tx.recordChange({
          deckId: row.deckId,
          domainId,
          hostname: row.hostname,
          fromStatus: 'failed',
          toStatus: 'active',
          providerId,
          reason: 'restored',
          actorId,
        });
        return next;
      });
      decisions.record('domain.restore', {
        outcome: 'accepted',
        domainId,
        actorId,
        fromStatus: 'failed',
        toStatus: 'active',
        ...ctx,
      });
      return { ok: true, domain: domain ?? row };
    },

    /** The scheduled run: every domain in `status`, one Cloudflare call each. */
    async checkDue(status: Status, ctx: Ctx): Promise<number> {
      const due = await domains.listByStatus(status);
      for (const row of due) await check(row.id, ctx);
      return due.length;
    },

    /** The audit row is written with the delete; Cloudflare is told after commit (the sweep retries). */
    async remove(domainId: string, actorId: string, ctx: Ctx): Promise<boolean> {
      const row = await domains.findById(domainId);
      if (!row) return false;
      const ended = await deps.transaction((tx) => drop(tx, row, 'removed', actorId));
      recordEnded(row, 'removed', ended, ctx);
      await cloudflare?.delete(row.providerId);
      return true;
    },

    /** D604: runs in the deck's soft-delete transaction; the returned step runs after commit. */
    async removeForDeck(
      tx: DbExecutor,
      deckId: string,
      actorId: string,
      ctx: Ctx,
    ): Promise<() => Promise<void>> {
      const row = await domains.findByDeck(deckId);
      if (!row) return async () => {};
      const ended = await drop(createDomainsTx(tx), row, 'deck_deleted', actorId);
      return async () => {
        recordEnded(row, 'deck_deleted', ended, ctx);
        await cloudflare?.delete(row.providerId);
      };
    },

    /** D616: deletes only ids this database recorded and no row uses. */
    async sweep(ctx: Ctx): Promise<void> {
      if (!cloudflare) return;
      const listed = await cloudflare.list();
      if (!listed.ok) return;
      const [recorded, rows] = await Promise.all([
        deps.recordedProviderIds(),
        domains.listWithDeck(),
      ]);
      const used = new Set(rows.map((r) => r.providerId));
      for (const { id } of listed.value) {
        const skip = !recorded.has(id) ? 'unknown_provider_id' : used.has(id) ? 'in_use' : null;
        if (skip) {
          decisions.record('domain.sweep', {
            outcome: 'skipped',
            reason: skip,
            providerId: id,
            ...ctx,
          });
          continue;
        }
        const del = await cloudflare.delete(id);
        decisions.record('domain.sweep', {
          outcome: del.ok ? 'deleted' : 'skipped',
          ...(del.ok ? {} : { reason: 'provider_error' as const }),
          providerId: id,
          ...ctx,
        });
      }
    },

    configured: !!cloudflare,
    list: () => domains.listWithDeck(),

    /** The CNAME target shown to admins; null when unconfigured or Cloudflare fails. */
    async cnameTarget(): Promise<string | null> {
      const res = await cloudflare?.getFallbackOrigin();
      return res?.ok ? res.value : null;
    },
  };
}

export type DomainsService = ReturnType<typeof createDomainsService>;
