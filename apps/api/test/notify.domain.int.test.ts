import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { deckDomains, pushSubscriptions, type DeckRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck } from '@gobbit/db/test';
import type { PushMessage } from '@gobbit/shared';
import { buildNotifyService } from '../src/push/push-wiring';
import type { PushSender, PushTarget } from '../src/push/push-sender';
import { json, setupApiTest } from './helpers';

/** 062 D609 (FR-023): a deck's push goes only to devices registered on its active domain. */
describe('push follows the deck domain (062)', () => {
  const sent: Array<{ target: PushTarget; message: PushMessage }> = [];
  const sender: PushSender = {
    async send(target, message) {
      sent.push({ target, message });
      return { kind: 'sent' };
    },
  };
  const ctx = setupApiTest({ push: sender });
  let deck: DeckRow;
  let editorEmail: string;
  let editorId: string;
  let domainId: string;
  let n = 0;

  const notify = () =>
    buildNotifyService({ db: ctx.t.db, env: ctx.env, mailer: ctx.mailer, push: sender });

  beforeAll(async () => {
    deck = await createDeck(ctx.t.db, ctx.world.owner, { slug: 'notify-domain', kind: 'shared' });
    const editor = await createAccountUser(ctx.t.db, { email: 'editor-nd@example.test' });
    await addMember(ctx.t.db, deck, editor, 'editor');
    await ctx.sessionFor(editor);
    editorEmail = editor.email;
    editorId = editor.id;
    const [d] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: 'nd.deck.test', status: 'pending', providerId: 'p-nd' })
      .returning({ id: deckDomains.id });
    domainId = d!.id;
  });

  beforeEach(() => {
    sent.length = 0;
  });

  const setStatus = (status: 'pending' | 'active' | 'failed') =>
    ctx.t.db.update(deckDomains).set({ status }).where(eq(deckDomains.id, domainId));

  async function dueReminder(title: string): Promise<void> {
    const res = await ctx.app.request(`/decks/${deck.slug}/items`, {
      method: 'POST',
      headers: ctx.as(editorEmail),
      body: JSON.stringify({
        type: 'reminder',
        title,
        payload: {
          deadline: new Date(Date.now() + 86_400_000).toISOString(),
          showBefore: { amount: 1, unit: 'hours' },
          dismiss: { mode: 'me', userIds: [] },
          timeZone: 'Europe/London',
        },
      }),
    });
    expect(res.status).toBe(201);
    const id = ((await json(res)) as { id: string }).id;
    await ctx.t.db.execute(sql`
      with d as (select now() - interval '5 minutes' as at)
      update items set payload = jsonb_set(payload, '{deadline}', to_jsonb(to_char((select at from d) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
       where id = ${id}`);
    await ctx.t.db.execute(
      sql`update reminders set deadline = date_trunc('milliseconds', now() - interval '5 minutes') where item_id = ${id}`,
    );
  }

  async function run(status: 'pending' | 'active' | 'failed') {
    await ctx.t.db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, editorId));
    const prefix = `https://push.test/${n++}`;
    await ctx.t.db.insert(pushSubscriptions).values([
      { userId: editorId, endpoint: `${prefix}/main`, p256dh: 'k', auth: 'a', domainId: null },
      { userId: editorId, endpoint: `${prefix}/dom`, p256dh: 'k', auth: 'a', domainId },
    ]);
    await setStatus('pending'); // the main host refuses an active domain's deck, so create first
    sent.length = 0;
    const mails = ctx.mailer.sent.length;
    await dueReminder(`Zebra ${prefix}`);
    await setStatus(status);
    await notify().tick(`job-${n}`);
    return {
      endpoints: sent.map((s) => s.target.endpoint.replace(prefix, '')),
      mails: ctx.mailer.sent.length - mails,
    };
  }

  it('sends only to main-app devices when the deck has no active domain', async () => {
    for (const status of ['pending', 'failed'] as const) {
      expect((await run(status)).endpoints).toEqual(['/main']);
    }
  });

  it('sends only to the domain devices while it is active, email unchanged', async () => {
    const r = await run('active');
    expect(r.endpoints).toEqual(['/dom']);
    expect(r.mails).toBe(1);
  });

  it('goes back to main-app devices once the domain is no longer active', async () => {
    expect((await run('failed')).endpoints).toEqual(['/main']);
  });
});
