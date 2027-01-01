import { LINK_ARTICLE_IMAGE_MIN_PX } from '@gobbit/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { Webhook } from 'svix';
import {
  authenticatorApps,
  ingestJobs,
  ingestTokens,
  itemEvents,
  items,
  memberships,
  sessions,
  type DeckRow,
  type UserRow,
} from '@gobbit/db';
import type { IngestChannel } from '@gobbit/shared';
import { addMember, createAccountUser, createCategory, createDeck } from '@gobbit/db/test';
import { ARTICLE_PAGE } from '@gobbit/db/test/ingest-pages';
import { createFakeExtractor } from '../src/ai/fake-extractor';
import type { SafeFetch } from '../src/fetch/safe-fetch';
import { autoPublish } from '../src/ingest/auto-publish';
import { normalizeRaw } from '../src/ingest/normalize-raw';
import { buildLinkPreview } from '../src/fetch/build-preview';
import { extractPage } from '../src/fetch/extract-page';
import { runDedup } from '../src/ingest/run-dedup';
import { createSharerRole } from '../src/ingest/sharer-role';
import type { InboundEmail } from '../src/ingest/email-mapping';
import type { ResendInbound } from '../src/ingest/resend-inbound';
import type { EmbedQueue } from '../src/jobs/embed-queue';
import { createIngestHandler, type IngestHandlerDeps } from '../src/jobs/ingest';
import { MemoryIngestUploads } from '../src/media/ingest-uploads';
import { RESEND_INBOUND_PATH } from '../src/routes/webhooks';
import { createPublishProposal, reviewTransaction } from '../src/review/publish-proposal';
import { createAssetsRepo } from '../src/repositories/assets.repo';
import { createCategoriesRepo } from '../src/repositories/categories.repo';
import { createDecksRepo } from '../src/repositories/decks.repo';
import { createDedupRepo } from '../src/repositories/dedup.repo';
import { createEmbeddingsRepo } from '../src/repositories/embeddings.repo';
import { createIngestJobsRepo } from '../src/repositories/ingest-jobs.repo';
import { createItemsRepo } from '../src/repositories/items.repo';
import { createLlmCallsRepo } from '../src/repositories/llm-calls.repo';
import { createMembershipsRepo } from '../src/repositories/memberships.repo';
import { createUsersRepo } from '../src/repositories/users.repo';
import { createMediaReferenceCheck } from '../src/services/media-reference';
import { json, setupApiTest } from './helpers';

class RecordingEmbedQueue implements EmbedQueue {
  readonly ids: string[] = [];
  async enqueueIfStale(itemId: string): Promise<void> {
    this.ids.push(itemId);
  }
}

const fakeFetch: SafeFetch = async (url) => ({
  status: 200,
  finalUrl: url,
  ms: 3,
  html: ARTICLE_PAGE,
  error: null,
});

const EMAIL_DOMAIN = 'in.example.com';
const WEBHOOK_SECRET = `whsec_${Buffer.from('auto-publish-integration-signing-key').toString('base64')}`;

/** D192/D193: a publisher's share on an opted-in deck is published by the worker, as the sharer. */
describe('ingest auto-publish (D193)', () => {
  const inbox = new Map<string, InboundEmail>();
  const emailInbound: ResendInbound = {
    getEmail: async (id) => inbox.get(id)!,
    downloadAttachments: async () => [],
  };
  const ctx = setupApiTest({
    env: {
      INGEST_EMAIL_DOMAIN: EMAIL_DOMAIN,
      RESEND_WEBHOOK_SECRET: WEBHOOK_SECRET,
      RESEND_API_KEY: 're-test',
    },
    ingest: {
      enabled: true,
      uploads: new MemoryIngestUploads(),
      queue: { enqueue: async () => {} },
      emailInbound,
    },
  });
  const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };

  function handler(opts: { script?: unknown[]; dedup?: IngestHandlerDeps['dedup'] | null } = {}) {
    const db = ctx.t.db;
    const embedQueue = new RecordingEmbedQueue();
    const jobs = createIngestJobsRepo(db);
    const decks = createDecksRepo(db);
    const roleOf = createSharerRole({
      users: createUsersRepo(db),
      decks,
      memberships: createMembershipsRepo(db),
    });
    const dedup: IngestHandlerDeps['dedup'] =
      opts.dedup === null
        ? undefined
        : (opts.dedup ??
          ((input) =>
            runDedup(
              {
                dedup: createDedupRepo(db),
                embedder: null,
                embeddings: createEmbeddingsRepo(db),
                llmCalls: createLlmCallsRepo(db),
              },
              input,
            )));
    const extractor = createFakeExtractor(opts.script ? { script: opts.script } : undefined);
    const run = createIngestHandler({
      smartShare: async () => true,
      jobs,
      categories: createCategoriesRepo(db),
      items: createItemsRepo(db),
      roleOf,
      normalize: (raw) =>
        normalizeRaw(raw, {
          buildPreview: (url, log) =>
            buildLinkPreview(
              {
                safeFetch: fakeFetch,
                fetchJson: null,
                extract: extractPage,
                articleMinPx: LINK_ARTICLE_IMAGE_MIN_PX,
              },
              url,
              log,
            ),
          imageUrl: (id) => id,
        }),
      extraction: {
        extractor,
        model: 'claude-haiku-5-5',
        escalationModel: 'claude-sonnet-5-5',
        llmCalls: createLlmCallsRepo(db),
      },
      embedQueue,
      log: () => undefined,
      logger: silent,
      dedup,
      assets: createAssetsRepo(db),
      autoPublish: (input) =>
        autoPublish(
          {
            decks,
            roleOf,
            publishProposal: createPublishProposal({
              transaction: reviewTransaction(db),
              mediaReference: createMediaReferenceCheck(createAssetsRepo(db)),
              now: () => new Date(),
            }),
            jobs,
            embedQueue,
            logger: silent,
          },
          input,
        ),
    });
    return { run, embedQueue, extractor };
  }

  async function deckWith(autoPublishShares: boolean): Promise<DeckRow> {
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { kind: 'communal' });
    return createDecksRepo(ctx.t.db).update(deck.id, { autoPublishShares });
  }

  async function shareJob(
    deck: DeckRow,
    user: UserRow,
    raw: Record<string, unknown> = { text: 'Bakery opens at 7', images: [] },
    channel: IngestChannel = 'paste',
  ): Promise<string> {
    const [job] = await ctx.t.db
      .insert(ingestJobs)
      // D729: stored by a sender who had passed the second step.
      .values({
        userId: user.id,
        deckId: deck.id,
        channel,
        raw: { ...raw, stepPassed: true } as never,
      })
      .returning();
    return job!.id;
  }

  const jobRow = async (id: string) =>
    (await ctx.t.db.select().from(ingestJobs).where(eq(ingestJobs.id, id)))[0]!;
  const itemOf = async (jobId: string) => {
    const job = await jobRow(jobId);
    return (await ctx.t.db.select().from(items).where(eq(items.id, job.resultItemId!)))[0]!;
  };

  async function member(deck: DeckRow, role: 'maintainer' | 'editor'): Promise<UserRow> {
    const user = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, user, role);
    await addMethod(user);
    return user;
  }

  const addMethod = (user: UserRow) =>
    ctx.t.db
      .insert(authenticatorApps)
      .values({ userId: user.id, keySealed: 'sealed', confirmedAt: ctx.clock.now(), lastStep: 1 });

  beforeAll(async () => {
    await addMethod(ctx.world.owner);
  });

  it("publishes the owner's share as the sharer, via ingest", async () => {
    const deck = await deckWith(true);
    const jobId = await shareJob(deck, ctx.world.owner);
    const { run, embedQueue } = handler();

    expect(await run(jobId)).toBe('proposed');

    const job = await jobRow(jobId);
    expect(job).toMatchObject({
      status: 'published',
      autoPublish: 'published',
      reviewedBy: ctx.world.owner.id,
    });
    expect(job.reviewedAt).toBeInstanceOf(Date);
    const item = await itemOf(jobId);
    expect(item.status).toBe('published');
    expect(item.verifiedAt).toBeInstanceOf(Date);
    const events = await ctx.t.db
      .select()
      .from(itemEvents)
      .where(and(eq(itemEvents.itemId, item.id), eq(itemEvents.kind, 'published')));
    expect(events).toEqual([
      expect.objectContaining({ via: 'ingest', actorUserId: ctx.world.owner.id }),
    ]);
    expect(embedQueue.ids).toContain(item.id);
  });

  it('a maintainer may publish directly too', async () => {
    const deck = await deckWith(true);
    const jobId = await shareJob(deck, await member(deck, 'maintainer'));
    const { run } = handler();

    await run(jobId);
    expect(await jobRow(jobId)).toMatchObject({ status: 'published', autoPublish: 'published' });
  });

  it("holds an editor's share for review (D96 unchanged)", async () => {
    const deck = await deckWith(true);
    const jobId = await shareJob(deck, await member(deck, 'editor'));
    const { run } = handler();

    await run(jobId);
    expect(await jobRow(jobId)).toMatchObject({
      status: 'proposed',
      autoPublish: 'held_not_publisher',
      reviewedBy: null,
    });
    expect((await itemOf(jobId)).status).toBe('proposed');
  });

  it('uses the role at processing time: a demoted sharer is held', async () => {
    const deck = await deckWith(true);
    const sharer = await member(deck, 'maintainer');
    const jobId = await shareJob(deck, sharer);
    await ctx.t.db
      .update(memberships)
      .set({ role: 'editor' })
      .where(and(eq(memberships.deckId, deck.id), eq(memberships.userId, sharer.id)));
    const { run } = handler();

    await run(jobId);
    expect(await jobRow(jobId)).toMatchObject({
      status: 'proposed',
      autoPublish: 'held_not_publisher',
    });
  });

  it('holds a likely duplicate', async () => {
    const deck = await deckWith(true);
    const first = await shareJob(deck, ctx.world.owner, {
      url: 'https://dan.example/',
      images: [],
    });
    const second = await shareJob(deck, ctx.world.owner, {
      url: 'https://dan.example/?utm_source=wa',
      images: [],
    });
    const { run } = handler();

    await run(first);
    await run(second);
    expect((await jobRow(first)).autoPublish).toBe('published');
    expect(await jobRow(second)).toMatchObject({
      status: 'proposed',
      autoPublish: 'held_duplicate',
    });
  });

  it('holds a share when the duplicate check failed', async () => {
    const deck = await deckWith(true);
    const jobId = await shareJob(deck, ctx.world.owner);
    const { run } = handler({
      dedup: async () => {
        throw new Error('db hiccup');
      },
    });

    await run(jobId);
    expect(await jobRow(jobId)).toMatchObject({
      status: 'proposed',
      autoPublish: 'held_duplicate_check_failed',
    });
  });

  it('holds a share the assistant could not place in a category', async () => {
    const deck = await deckWith(true);
    const jobId = await shareJob(deck, ctx.world.owner);
    const { run } = handler({
      script: [
        {
          type: 'text',
          title: 'Bakery hours',
          body: 'Bakery opens at 7',
          categoryIds: [],
          newCategory: null,
          language: 'en',
          confidence: 0.9,
        },
      ],
    });

    await run(jobId);
    expect(await jobRow(jobId)).toMatchObject({
      status: 'proposed',
      autoPublish: 'held_needs_category',
    });
  });

  it('records nothing with the setting off', async () => {
    const deck = await deckWith(false);
    const jobId = await shareJob(deck, ctx.world.owner);
    const { run } = handler();

    await run(jobId);
    expect(await jobRow(jobId)).toMatchObject({ status: 'proposed', autoPublish: null });
  });

  it('leaves MCP proposals to review', async () => {
    const deck = await deckWith(true);
    const jobId = await shareJob(deck, ctx.world.owner, undefined, 'mcp');
    const { run } = handler();

    await run(jobId);
    expect(await jobRow(jobId)).toMatchObject({ status: 'proposed', autoPublish: null });
  });

  /** 072 D729: a share counts as passed only when its sender had passed a second step. */
  describe('second step of the sender', () => {
    const removeMethod = async (user: UserRow) => {
      const res = await ctx.app.request('/me/second-step/app', {
        method: 'DELETE',
        headers: ctx.asCookie(user.email),
      });
      expect(res.ok).toBe(true);
    };

    /** An opted-in deck and a maintainer of it with a session, passed only with a method. */
    async function sharer(opts: { method: boolean }) {
      const deck = await deckWith(true);
      const user = await createAccountUser(ctx.t.db);
      await addMember(ctx.t.db, deck, user, 'maintainer');
      const secret = await createCategory(ctx.t.db, deck, { visibility: 'private' });
      if (opts.method) await addMethod(user);
      await ctx.sessionFor(user, { secondStepAt: opts.method ? ctx.clock.now() : null });
      return { deck, user, secret };
    }

    async function setUp(user: UserRow) {
      await addMethod(user);
      await ctx.sessionFor(user);
    }

    async function tokenFor(user: UserRow, deck: DeckRow): Promise<string> {
      const res = await ctx.app.request('/me/ingest-tokens', {
        method: 'POST',
        headers: ctx.as(user.email),
        body: JSON.stringify({ label: 'shortcut', deckId: deck.id }),
      });
      expect(res.status).toBe(201);
      return (await json(res)).token;
    }

    async function submit(headers: Record<string, string>, body: object): Promise<string> {
      const res = await ctx.app.request('/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(202);
      return (await json(res)).id;
    }

    const byToken = (token: string, text: string) =>
      submit({ Authorization: `Bearer ${token}` }, { text });

    async function byMail(user: UserRow, token: string, text: string): Promise<string> {
      const emailId = `em_${token.slice(4, 16)}`;
      const to = `${token.slice(4)}@${EMAIL_DOMAIN}`;
      inbox.set(emailId, { to: [to], subject: text, text, html: null, attachments: [] });
      const payload = JSON.stringify({
        type: 'email.received',
        created_at: new Date().toISOString(),
        data: { email_id: emailId, from: 'me@example.test', to: [to], subject: text },
      });
      const now = new Date();
      const res = await ctx.app.request(RESEND_INBOUND_PATH, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'svix-id': `msg_${emailId}`,
          'svix-timestamp': String(Math.floor(now.getTime() / 1000)),
          'svix-signature': new Webhook(WEBHOOK_SECRET).sign(`msg_${emailId}`, now, payload),
        },
        body: payload,
      });
      expect(res.status).toBe(200);
      const rows = await ctx.t.db.select().from(ingestJobs).where(eq(ingestJobs.userId, user.id));
      return rows.find((j) => j.channel === 'email')!.id;
    }

    async function outcome(jobId: string): Promise<string | null> {
      await handler().run(jobId);
      return (await jobRow(jobId)).autoPublish;
    }

    it('holds a token and its mail address made before the first method', async () => {
      const { deck, user, secret } = await sharer({ method: false });
      const token = await tokenFor(user, deck);
      await setUp(user);

      for (const jobId of [
        await byToken(token, 'Ferry leaves Tuesdays'),
        await byMail(user, token, 'Plumber rota attached'),
      ]) {
        const { run, extractor } = handler();
        await run(jobId);
        expect(await jobRow(jobId)).toMatchObject({
          status: 'proposed',
          autoPublish: 'held_second_step',
        });
        const offered = extractor.calls[0]!.input.categories.map((c) => c.id);
        expect(offered.length).toBeGreaterThan(0);
        expect(offered).not.toContain(secret.id);
      }
    });

    it('publishes a token made in a passed session, until the last method is removed', async () => {
      const { deck, user, secret } = await sharer({ method: true });
      const token = await tokenFor(user, deck);

      const first = await byToken(token, 'Ferry leaves Tuesdays');
      const { run, extractor } = handler();
      await run(first);
      expect((await jobRow(first)).autoPublish).toBe('published');
      expect(extractor.calls[0]!.input.categories.map((c) => c.id)).toContain(secret.id);

      await removeMethod(user);
      expect(await outcome(await byToken(token, 'Plumber rota attached'))).toBe('held_second_step');
      await setUp(user);
      expect(await outcome(await byToken(token, 'Choir moved hall'))).toBe('held_second_step');
    });

    it('holds a token after a reset, also after a new setup', async () => {
      const { deck, user } = await sharer({ method: true });
      const token = await tokenFor(user, deck);
      // shortcut: the reset route is T043; these are its writes (D730).
      await ctx.t.db.delete(authenticatorApps).where(eq(authenticatorApps.userId, user.id));
      await ctx.t.db
        .update(ingestTokens)
        .set({ secondStepAt: null })
        .where(eq(ingestTokens.userId, user.id));
      await ctx.t.db.delete(sessions).where(eq(sessions.userId, user.id));

      expect(await outcome(await byToken(token, 'Ferry leaves Tuesdays'))).toBe('held_second_step');
      await setUp(user);
      expect(await outcome(await byToken(token, 'Plumber rota attached'))).toBe('held_second_step');
    });

    it('publishes a share from a passed session, also when retried', async () => {
      const { deck, user } = await sharer({ method: true });
      const direct = await submit(ctx.as(user.email), {
        text: 'Ferry leaves Tuesdays',
        deckId: deck.id,
      });
      expect(await outcome(direct)).toBe('published');

      const failed = await submit(ctx.as(user.email), {
        text: 'Plumber rota attached',
        deckId: deck.id,
      });
      await ctx.t.db.update(ingestJobs).set({ status: 'failed' }).where(eq(ingestJobs.id, failed));
      const retry = await ctx.app.request(`/shares/${failed}/retry`, {
        method: 'POST',
        headers: ctx.as(user.email),
      });
      expect(retry.status).toBe(202);
      expect(await outcome(failed)).toBe('published');
    });

    it('holds a flagged share still queued when the last method is removed', async () => {
      const { deck, user } = await sharer({ method: true });
      const jobId = await submit(ctx.as(user.email), {
        text: 'Ferry leaves Tuesdays',
        deckId: deck.id,
      });
      await removeMethod(user);
      expect((await jobRow(jobId)).raw).toHaveProperty('stepPassed', true);
      expect(await outcome(jobId)).toBe('held_second_step');
    });

    it('holds a stored share without the flag', async () => {
      const { deck, user } = await sharer({ method: true });
      const [job] = await ctx.t.db
        .insert(ingestJobs)
        .values({
          userId: user.id,
          deckId: deck.id,
          channel: 'paste',
          raw: { text: 'Ferry leaves Tuesdays', images: [] },
        })
        .returning();
      expect(await outcome(job!.id)).toBe('held_second_step');
    });

    it('ignores stepPassed sent by a client', async () => {
      const { deck, user } = await sharer({ method: false });
      const token = await tokenFor(user, deck);
      await setUp(user);

      const jobId = await submit(
        { Authorization: `Bearer ${token}` },
        { text: 'Ferry leaves Tuesdays', stepPassed: true },
      );
      expect((await jobRow(jobId)).raw).not.toHaveProperty('stepPassed');
      expect(await outcome(jobId)).toBe('held_second_step');
    });
  });
});
