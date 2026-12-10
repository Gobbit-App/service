import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { personalData } from '../src/privacy/personal-data';
import { setupApiTest } from './helpers';

describe('personal data registry against the migrated database (FR-014)', () => {
  const ctx = setupApiTest();

  it('has an entry for every table, and names any that is missing', async () => {
    const res = await ctx.t.db.execute(
      sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    const rows = (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as {
      table_name: string;
    }[];
    const tables = rows.map((r) => r.table_name).sort();
    expect(tables.length).toBeGreaterThan(0);
    const missing = tables.filter((n) => !(n in personalData));
    expect(missing, `tables with no personal-data entry: ${missing.join(', ')}`).toEqual([]);
    const extra = Object.keys(personalData).filter((n) => !tables.includes(n));
    expect(extra, `entries with no table: ${extra.join(', ')}`).toEqual([]);
  });

  it('agrees with the ON DELETE rule of every foreign key to users or accounts', async () => {
    const res = await ctx.t.db.execute(
      sql`SELECT c.conrelid::regclass::text AS tbl, c.confdeltype AS rule
          FROM pg_constraint c
          WHERE c.contype = 'f' AND c.confrelid IN ('public.users'::regclass, 'public.accounts'::regclass)`,
    );
    const rows = (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as {
      tbl: string;
      rule: string;
    }[];
    expect(rows.length).toBeGreaterThan(0);
    const wrong = rows.flatMap(({ tbl, rule }) => {
      const fate = personalData[tbl.replace(/^public\./, '').replace(/"/g, '')]?.fate ?? [];
      const want = rule === 'c' ? 'erase' : rule === 'n' ? 'unlink' : null;
      return want && fate.includes(want)
        ? []
        : [`${tbl} (ON DELETE ${rule}) needs ${want ?? 'a cascade or set null'}`];
    });
    expect(wrong, wrong.join('; ')).toEqual([]);
  });
});
