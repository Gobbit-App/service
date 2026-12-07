import { and, count, eq, gte, lt } from 'drizzle-orm';
import { mailSends, type Db, type NewMailSendRow } from '@gobbit/db';

export const startOfUtcDay = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

export const startOfUtcMonth = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

export function createMailSendsRepo(db: Db) {
  return {
    async insert(row: Pick<NewMailSendRow, 'kind' | 'outcome'>): Promise<void> {
      await db.insert(mailSends).values(row);
    },

    async countSentSince(since: Date): Promise<{ kind: string; count: number }[]> {
      const rows = await db
        .select({ kind: mailSends.kind, count: count() })
        .from(mailSends)
        .where(and(eq(mailSends.outcome, 'sent'), gte(mailSends.createdAt, since)))
        .groupBy(mailSends.kind);
      return rows.map((r) => ({ kind: r.kind, count: Number(r.count) }));
    },

    async pruneOlderThan(cutoff: Date): Promise<number> {
      const rows = await db
        .delete(mailSends)
        .where(lt(mailSends.createdAt, cutoff))
        .returning({ id: mailSends.id });
      return rows.length;
    },
  };
}

export type MailSendsRepo = ReturnType<typeof createMailSendsRepo>;
