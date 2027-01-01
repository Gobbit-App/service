import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { authenticatorApps, ingestJobs, items, type DeckRow, type UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createCategory, createDeck } from '@gobbit/db/test';
import { createFakeExtractor } from '../src/ai/fake-extractor';
import { autoPublish } from '../src/ingest/auto-publish';
import { normalizeRaw } from '../src/ingest/normalize-raw';
import { runDedup } from '../src/ingest/run-dedup';
import { createSharerRole } from '../src/ingest/sharer-role';
import { createIngestHandler } from '../src/jobs/ingest';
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
import { createPublishProposal, reviewTransaction } from '../src/review/publish-proposal';
import { createMediaReferenceCheck } from '../src/services/media-reference';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const DAY_MS = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY_MS).toISOString();

const surveyOutput = (survey: Record<string, unknown> = {}, categoryIds: string[] = []) => ({
  type: 'survey',
  title: 'Picnic day',
  body: '',
  survey: { question: 'Which day for the picnic?', answers: ['Saturday', 'Sunday'], ...survey },
  categoryIds,
  newCategory: null,
  language: 'en',
  confidence: 0.9,
});

const payload = (deadline: string | null) => ({
  answers: ['Red', 'Blue'],
  multi: false,
  allowOther: false,
  deadline,
  noDeadline: false,
  resultsOpen: false,
  anonymous: true,
  showToVisitors: false,
});

/** 056 US6 (D529): shares proposed as surveys, held, deduplicated and gated at publish. */
describe('ingest surveys (D529)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    logger: capture.logger,
    ingest: { enabled: true, queue: { enqueue: async () => undefined } },
  });
  const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };
  let maintainer: UserRow;
  let editor: UserRow;

  beforeAll(async () => {
    maintainer = await createAccountUser(ctx.t.db);
    editor = await createAccountUser(ctx.t.db);
    await ctx.sessionFor(maintainer);
    // 072: whoever publishes has set up the second step.
    for (const user of [maintainer, ctx.world.owner]) {
      await ctx.t.db
        .insert(authenticatorApps)
        .values({ userId: user.id, keySealed: 'sealed', confirmedAt: new Date(), lastStep: 1 });
    }
  });

  function handler(output: unknown) {
    const db = ctx.t.db;
    const embedQueue = { enqueueIfStale: async () => undefined };
    const jobs = createIngestJobsRepo(db);
    const decks = createDecksRepo(db);
    const roleOf = createSharerRole({
      users: createUsersRepo(db),
      decks,
      memberships: createMembershipsRepo(db),
    });
    return createIngestHandler({
      smartShare: async () => true,
      jobs,
      categories: createCategoriesRepo(db),
      items: createItemsRepo(db),
      roleOf,
      normalize: (raw) =>
        normalizeRaw(raw, {
          buildPreview: async () => {
            throw new Error('text shares fetch nothing');
          },
          imageUrl: (id) => id,
        }),
      extraction: {
        extractor: createFakeExtractor({ script: [output] }),
        model: 'claude-haiku-5-5',
        escalationModel: 'claude-sonnet-5-5',
        llmCalls: createLlmCallsRepo(db),
      },
      embedQueue,
      log: () => undefined,
      logger: capture.logger,
      dedup: (input) =>
        runDedup(
          {
            dedup: createDedupRepo(db),
            embedder: null,
            embeddings: createEmbeddingsRepo(db),
            llmCalls: createLlmCallsRepo(db),
          },
          input,
        ),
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
      survey: {
        isPersonalDeck: async (id) => (await decks.findById(id))?.kind === 'personal',
      },
    });
  }

  async function deck(autoPublishShares = false): Promise<DeckRow> {
    const created = await createDeck(ctx.t.db, ctx.world.owner, { kind: 'communal' });
    await addMember(ctx.t.db, created, maintainer, 'maintainer');
    await addMember(ctx.t.db, created, editor, 'editor');
    return autoPublishShares
      ? createDecksRepo(ctx.t.db).update(created.id, { autoPublishShares: true })
      : created;
  }

  async function share(
    d: DeckRow,
    user: UserRow,
    output: unknown = surveyOutput(),
  ): Promise<string> {
    const raw = {
      text: 'Picnic: Saturday or Sunday? Vote by the 20th.',
      images: [],
      stepPassed: true,
    };
    const [job] = await ctx.t.db
      .insert(ingestJobs)
      .values({ userId: user.id, deckId: d.id, channel: 'pwa', raw: raw as never })
      .returning();
    expect(await handler(output)(job!.id)).toBe('proposed');
    return job!.id;
  }

  const jobRow = async (id: string) =>
    (await ctx.t.db.select().from(ingestJobs).where(eq(ingestJobs.id, id)))[0]!;
  const itemOf = async (jobId: string) => {
    const job = await jobRow(jobId);
    return (await ctx.t.db.select().from(items).where(eq(items.id, job.resultItemId!)))[0]!;
  };

  it('proposes a maintainer share as a survey with no deadline and logs it', async () => {
    const d = await deck();
    const jobId = await share(d, maintainer);

    const item = await itemOf(jobId);
    expect(item).toMatchObject({ type: 'survey', status: 'proposed' });
    expect(item.payload).toMatchObject({ answers: ['Saturday', 'Sunday'], deadline: null });
    await capture.flush();
    const line = expectDecision(capture.lines, 'ingest.survey_extract', {
      outcome: 'survey_proposed',
    });
    expect(line).toMatchObject({ deadline: 'none', jobId, deckId: d.id, userId: maintainer.id });
  });

  it('falls back to a text proposal for an editor share', async () => {
    const d = await deck();
    const jobId = await share(d, editor);
    expect((await itemOf(jobId)).type).toBe('text');
    await capture.flush();
    expectDecision(capture.lines, 'ingest.survey_extract', {
      outcome: 'survey_fallback',
      reason: 'not_allowed',
    });
  });

  it('falls back to a text proposal in a personal deck', async () => {
    const personal = await createDeck(ctx.t.db, ctx.world.owner, { kind: 'personal' });
    const jobId = await share(personal, ctx.world.owner);
    expect((await itemOf(jobId)).type).toBe('text');
    await capture.flush();
    expectDecision(capture.lines, 'ingest.survey_extract', {
      outcome: 'survey_fallback',
      reason: 'personal_deck',
    });
  });

  it('keeps a stated future deadline', async () => {
    const d = await deck();
    const deadline = inDays(10);
    const jobId = await share(d, maintainer, surveyOutput({ deadline }));
    expect((await itemOf(jobId)).payload).toMatchObject({ deadline });
    await capture.flush();
    expect(
      expectDecision(capture.lines, 'ingest.survey_extract', { outcome: 'survey_proposed' }),
    ).toMatchObject({ deadline: 'kept', jobId });
  });

  it('holds an auto-publish survey share as held_survey', async () => {
    const d = await deck(true);
    const cat = await createCategory(ctx.t.db, d);
    const jobId = await share(d, maintainer, surveyOutput({ deadline: inDays(5) }, [cat.id]));
    expect(await jobRow(jobId)).toMatchObject({ status: 'proposed', autoPublish: 'held_survey' });
    expect((await itemOf(jobId)).status).toBe('proposed');
  });

  it('flags the same question and answers shared twice as a possible duplicate', async () => {
    const d = await deck();
    const first = await itemOf(await share(d, maintainer));
    const again = await share(d, maintainer);
    expect((await jobRow(again)).dedup).toMatchObject({
      action: 'possible_duplicate',
      itemId: first.id,
    });
  });

  describe('publishing a proposed survey', () => {
    const post = (path: string, body: unknown) =>
      ctx.app.request(path, {
        method: 'POST',
        headers: ctx.as(maintainer.email),
        body: JSON.stringify(body),
      });

    async function proposed(d: DeckRow, deadline: string | null) {
      const cat = await createCategory(ctx.t.db, d);
      const { rows } = await ctx.t.pool.query(
        `INSERT INTO items (deck_id, type, status, title, payload, created_by)
         VALUES ($1, 'survey', 'proposed', 'Colour?', $2, $3) RETURNING id`,
        [d.id, JSON.stringify(payload(deadline)), maintainer.id],
      );
      const id = rows[0].id as string;
      await ctx.t.pool.query(
        'INSERT INTO item_categories (item_id, category_id, deck_id) VALUES ($1, $2, $3)',
        [id, cat.id, d.id],
      );
      await ctx.t.db.insert(ingestJobs).values({
        userId: maintainer.id,
        deckId: d.id,
        channel: 'pwa',
        status: 'proposed',
        raw: { text: 'x', images: [] } as never,
        dedup: { action: 'new', itemId: null, similarity: null, via: 'none' },
        resultItemId: id,
      });
      return id;
    }

    it.each([
      ['without a deadline', null, 'survey-deadline-required'],
      ['with a passed deadline', '2020-01-01T00:00:00.000Z', 'survey-deadline-past'],
    ])('refuses %s with 422', async (_n, deadline, problem) => {
      const d = await deck();
      const id = await proposed(d, deadline);
      const res = await post(`/items/${id}/publish`, {});
      expect(res.status).toBe(422);
      expect((await json(res)).type).toBe(`/problems/${problem}`);
      expect((await ctx.t.db.select().from(items).where(eq(items.id, id)))[0]!.status).toBe(
        'proposed',
      );
    });

    it('publishes with a future deadline', async () => {
      const d = await deck();
      const id = await proposed(d, inDays(4));
      expect((await post(`/items/${id}/publish`, {})).status).toBe(200);
    });

    // Assumes the per-item refusal lands in the existing catch as 'publish-failed'.
    it('skips a survey without a deadline in publish-many and publishes the rest', async () => {
      const d = await deck();
      const bad = await proposed(d, null);
      const good = await proposed(d, inDays(4));
      const res = await post(`/decks/${d.id}/review/publish`, { ids: [bad, good] });
      expect(res.status).toBe(200);
      expect(await json(res)).toEqual({
        published: [good],
        skipped: [{ id: bad, reason: 'publish-failed' }],
      });
    });

    it('refuses a merge with 409 survey-merge', async () => {
      const d = await deck();
      const target = await proposed(d, inDays(4));
      await ctx.t.pool.query(`UPDATE items SET status = 'published' WHERE id = $1`, [target]);
      const id = await proposed(d, inDays(6));
      await ctx.t.db
        .update(ingestJobs)
        .set({ dedup: { action: 'update', itemId: target, similarity: null, via: 'explicit' } })
        .where(eq(ingestJobs.resultItemId, id));
      const res = await post(`/items/${id}/publish`, { mode: 'update' });
      expect(res.status).toBe(409);
      expect((await json(res)).type).toBe('/problems/survey-merge');
    });
  });
});
