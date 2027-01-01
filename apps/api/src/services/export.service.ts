import { accountExportSchema } from '@gobbit/shared/account-export';
import { EXPORT_PER_HOUR } from '@gobbit/shared';
import type { AccountExportRepo } from '../repositories/account-export.repo';
import type { RateLimitService } from './rate-limit.service';
import type { DecisionLogger } from '../lib/decision-event';
import { rateKeys } from '../lib/rate-window';
import { rateLimited } from '../errors/http-errors';
import { PAGE_IMAGE_TRANSFORMATION, type ImageUrlFor } from '../public/render-item';
import type { ExportDecisions } from './export.events';
import type { CurrentUser } from '../types';

export interface ExportDeps {
  repo: AccountExportRepo;
  rateLimits: Pick<RateLimitService, 'check'>;
  imageUrl: ImageUrlFor;
  decisions: DecisionLogger<ExportDecisions>;
  now: () => Date;
}

const iso = (d: Date) => d.toISOString();
const isoOrNull = (d: Date | null) => (d ? iso(d) : null);

/** Coarse browser name; the raw user agent never leaves the server. */
export function browserName(ua: string | null): string {
  if (!ua) return 'Unknown browser';
  const name = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\/|CriOS/.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : null;
  if (!name) return 'Unknown browser';
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : null;
  return os ? `${name} on ${os}` : name;
}

export function createExportService({ repo, rateLimits, imageUrl, decisions, now }: ExportDeps) {
  const url = (publicId: string) => imageUrl(publicId, PAGE_IMAGE_TRANSFORMATION);

  /** Replaces every stored `publicId` in a payload (images, link and event previews) with a delivery `url`. */
  function withUrls(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(withUrls);
    if (value === null || typeof value !== 'object') return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'publicId' && typeof v === 'string') out.url = url(v);
      else out[k] = withUrls(v);
    }
    return out;
  }

  return {
    /** The export as one JSON body, serialised once. */
    async build(user: CurrentUser, requestId: string): Promise<string> {
      const check = await rateLimits.check(rateKeys.exportUser(user.id), EXPORT_PER_HOUR);
      if (!check.allowed) {
        decisions.record('me.export', { outcome: 'limited', requestId, userId: user.id });
        throw rateLimited(check.retryAfterSeconds);
      }

      const at = now();
      const [profile, deckRows] = await Promise.all([
        repo.profile(user.id),
        repo.decks(user.id, user.accountId, user.stepPassed),
      ]);
      const [
        cards,
        favoritesOnOthers,
        reactions,
        mutes,
        surveys,
        shares,
        invites,
        searches,
        reports,
        sessions,
        push,
        tokens,
        google,
        password,
        secondStep,
      ] = await Promise.all([
        repo.cards(user.id, deckRows),
        repo.favoritesOnOthers(user.id, deckRows),
        repo.reactions(user.id, deckRows),
        repo.eventMutes(user.id, deckRows),
        repo.surveyAnswers(user.id, deckRows),
        repo.sharesSent(user.id),
        repo.invitesSent(user.id),
        repo.searches(user.id),
        repo.reportsMade(user.id),
        repo.sessions(user.id),
        repo.pushSubscriptions(user.id),
        repo.ingestTokens(user.id),
        repo.googleIdentity(user.id),
        repo.passwordCredential(user.id),
        repo.secondStep(user.id),
      ]);
      const cardCategories = await repo.cardCategories(user.id, deckRows);
      const personal = deckRows.find((d) => d.kind === 'personal');
      const personalCategories = personal ? await repo.personalDeckCategories(personal.id) : [];

      const namesByCard = new Map<string, string[]>();
      for (const { itemId, name } of cardCategories) {
        namesByCard.set(itemId, [...(namesByCard.get(itemId) ?? []), name]);
      }
      const deckName = new Map(deckRows.map((d) => [d.id, d.name]));

      const decks = deckRows.map((d) => {
        const deckCards = cards.filter((c) => c.deckId === d.id);
        const names =
          d.kind === 'personal'
            ? personalCategories.map((c) => c.name)
            : [...new Set(deckCards.flatMap((c) => namesByCard.get(c.id) ?? []))];
        return {
          name: d.name,
          kind: d.kind,
          role: d.role,
          joinedAt: iso(d.joinedAt),
          categories: names.map((name) => ({ name })),
          cards: deckCards.map((c) => ({
            type: c.type,
            title: c.title,
            body: c.body,
            payload: withUrls(c.payload) as Record<string, unknown>,
            coverUrl: c.cover?.publicId ? url(c.cover.publicId) : null,
            categories: namesByCard.get(c.id) ?? [],
            sources: c.sourceUrl ? [{ label: c.sourceKind, url: c.sourceUrl }] : [],
            status: c.status,
            favorite: c.favorite,
            createdAt: iso(c.createdAt),
            updatedAt: iso(c.updatedAt),
          })),
        };
      });

      const inviteState = (i: (typeof invites)[number]) =>
        i.cancelledAt
          ? 'cancelled'
          : i.convertedAt
            ? 'accepted'
            : i.expiresAt && i.expiresAt <= at
              ? 'expired'
              : 'pending';

      const { consentHistory, analyticsConsent, avatar, reminderEmails, ...rest } = profile;
      const doc = accountExportSchema.parse({
        format: 'gobbit-account-export',
        version: 1,
        exportedAt: iso(at),
        profile: {
          email: rest.email,
          username: rest.username,
          firstName: rest.firstName,
          lastName: rest.lastName,
          location: rest.location,
          avatarUrl: avatar?.publicId ? url(avatar.publicId) : null,
          createdAt: iso(rest.createdAt),
          registeredVia: rest.registeredVia,
          settings: { reminderEmails },
          analyticsConsent: {
            state: analyticsConsent,
            history: consentHistory.map((h) => ({ state: h.state, at: iso(h.at) })),
          },
        },
        decks,
        favorites: favoritesOnOthers.map((f) => ({
          deck: deckName.get(f.deckId) ?? '',
          title: f.title,
        })),
        reactions: reactions.map((r) => ({
          deck: deckName.get(r.deckId) ?? '',
          title: r.title,
          kind: r.kind,
        })),
        surveyAnswers: surveys.map((s) => {
          const answers = (s.payload as { answers?: string[] }).answers ?? [];
          const picked = s.choices.map((i) => answers[i]).filter((a): a is string => !!a);
          return {
            deck: deckName.get(s.deckId) ?? '',
            survey: s.survey,
            answer: [...picked, ...(s.other ? [s.other] : [])].join(', '),
            at: iso(s.at),
          };
        }),
        sharesSent: shares.map((s) => ({ ...s, at: iso(s.at) })),
        eventMutes: mutes.map((m) => ({
          deck: deckName.get(m.deckId) ?? '',
          card: m.card,
          at: iso(m.at),
        })),
        invitesSent: invites.map((i) => ({
          deck: i.deck,
          role: i.role,
          state: inviteState(i),
          at: iso(i.at),
        })),
        reportsMade: reports.map((r) => ({
          ...r,
          createdAt: iso(r.createdAt),
          closedAt: r.closedAt ? iso(r.closedAt) : null,
        })),
        searches: searches.map((s) => ({ query: s.query, at: iso(s.at) })),
        secondStep: {
          authenticatorApp: secondStep.authenticatorApp && {
            createdAt: iso(secondStep.authenticatorApp.createdAt),
            confirmedAt: isoOrNull(secondStep.authenticatorApp.confirmedAt),
            lastUsedAt: isoOrNull(secondStep.authenticatorApp.lastUsedAt),
          },
          passkeys: secondStep.passkeys.map((p) => ({
            createdAt: iso(p.createdAt),
            lastUsedAt: isoOrNull(p.lastUsedAt),
          })),
          recoveryCodes: secondStep.recoveryCodes.map((c) => ({
            createdAt: iso(c.createdAt),
            usedAt: isoOrNull(c.usedAt),
          })),
          rememberedDevices: secondStep.rememberedDevices.map((d) => ({
            passedAt: iso(d.passedAt),
            expiresAt: iso(d.expiresAt),
          })),
        },
        devices: {
          sessions: sessions.map((s) => ({
            createdAt: iso(s.createdAt),
            lastSeenAt: iso(s.lastSeenAt),
            browser: browserName(s.userAgent),
          })),
          pushSubscriptions: push.map((p) => ({ createdAt: iso(p.createdAt) })),
          shareTokens: tokens.map((t) => ({
            label: t.label,
            createdAt: iso(t.createdAt),
            lastUsedAt: t.lastUsedAt ? iso(t.lastUsedAt) : null,
          })),
          googleSignIn: google ? { linked: true, linkedAt: iso(google.linkedAt) } : null,
          password: password
            ? { setAt: iso(password.setAt), changedAt: iso(password.changedAt) }
            : null,
        },
      });

      const body = JSON.stringify(doc);
      decisions.record('me.export', {
        outcome: 'served',
        requestId,
        userId: user.id,
        cardCount: cards.length,
        bytes: Buffer.byteLength(body),
      });
      return body;
    },
  };
}

export type ExportService = ReturnType<typeof createExportService>;
