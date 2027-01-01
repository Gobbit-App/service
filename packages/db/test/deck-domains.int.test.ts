import { describe, it, expect } from 'vitest';
import { runMigrations, rollbackLatest, getLatestMigrationTag } from '../src/migrations';
import { withTestDb } from './db-fixture';

const TAG = '0041_custom_deck_domains';

describe('0041_custom_deck_domains (062)', () => {
  const t = withTestDb({ template: false });
  const q = (sql: string, args: unknown[] = []) => t.pool.query(sql, args);
  let seq = 0;

  async function mkDeck(): Promise<string> {
    const a = await q(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const d = await q(
      `INSERT INTO decks (owner_account_id, kind, name, slug) VALUES ($1, 'shared', 'D', $2) RETURNING id`,
      [a.rows[0].id, `dd-${++seq}`],
    );
    return d.rows[0].id;
  }
  async function mkUser(): Promise<string> {
    const a = await q(`INSERT INTO accounts (name) VALUES ('T') RETURNING id`);
    const u = await q(
      `INSERT INTO users (account_id, email, display_name) VALUES ($1, $2, 'P') RETURNING id`,
      [a.rows[0].id, `dd${++seq}@example.test`],
    );
    return u.rows[0].id;
  }
  const mkDomain = async (deckId: string, hostname = `h${++seq}.example.org`) =>
    (
      await q(
        `INSERT INTO deck_domains (deck_id, hostname, provider_id) VALUES ($1, $2, 'cf1') RETURNING id, status`,
        [deckId, hostname],
      )
    ).rows[0];
  const count = async (table: string) =>
    Number((await q(`SELECT count(*) AS n FROM ${table}`)).rows[0].n);

  it('applies, enforces constraints, cascades, and rolls back', async () => {
    await runMigrations(t.pool);
    expect(await rollbackLatest(t.pool)).toBe('0048_second_step');
    expect(await rollbackLatest(t.pool)).toBe('0047_reader_language');
    expect(await rollbackLatest(t.pool)).toBe('0046_item_last_checked');
    expect(await rollbackLatest(t.pool)).toBe('0045_waitlist_summary_registered');
    expect(await rollbackLatest(t.pool)).toBe('0044_item_reactions');
    expect(await rollbackLatest(t.pool)).toBe('0043_password_sign_in');
    expect(await rollbackLatest(t.pool)).toBe('0042_card_reports');
    expect(await getLatestMigrationTag(t.pool)).toBe(TAG);

    const deckId = await mkDeck();
    const dom = await mkDomain(deckId, 'a.example.org');
    expect(dom.status).toBe('pending');
    await expect(mkDomain(deckId)).rejects.toThrow(/deck_domains_deck_id/);
    await expect(mkDomain(await mkDeck(), 'a.example.org')).rejects.toThrow(
      /deck_domains_hostname/,
    );
    await expect(mkDomain(await mkDeck(), 'B.example.org')).rejects.toThrow(
      /deck_domains_hostname_lower/,
    );
    await expect(
      q(`INSERT INTO deck_domains (deck_id, hostname) VALUES ($1, 'c.example.org')`, [
        await mkDeck(),
      ]),
    ).rejects.toThrow(/provider_id/);

    // handoff needs a domain
    const link = (domainId: string | null) =>
      q(
        `INSERT INTO magic_links (email, token_hash, purpose, expires_at, domain_id)
         VALUES ('x@example.test', $1, 'handoff', now() + interval '1 hour', $2)`,
        [`th${++seq}`, domainId],
      );
    await expect(link(null)).rejects.toThrow(/magic_links_handoff_domain/);
    await link(dom.id);

    const userId = await mkUser();
    await q(
      `INSERT INTO sessions (user_id, token_hash, kind, expires_at, domain_id)
       VALUES ($1, 'sh1', 'cookie', now() + interval '1 day', $2)`,
      [userId, dom.id],
    );
    await q(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, domain_id)
       VALUES ($1, 'https://push.example/1', 'p', 'a', $2)`,
      [userId, dom.id],
    );
    // main-domain rows keep a null domain
    await q(
      `INSERT INTO sessions (user_id, token_hash, kind, expires_at)
       VALUES ($1, 'sh2', 'cookie', now() + interval '1 day')`,
      [userId],
    );

    // audit defaults and reason check
    const change = (reason: string) =>
      q(
        `INSERT INTO deck_domain_changes (hostname, provider_id, reason) VALUES ('a.example.org', 'cf1', $1) RETURNING sessions_ended, links_expired, invite_links_revoked`,
        [reason],
      );
    for (const r of ['assigned', 'activated', 'failed', 'restored', 'removed', 'deck_deleted']) {
      expect((await change(r)).rows[0]).toEqual({
        sessions_ended: 0,
        links_expired: 0,
        invite_links_revoked: 0,
      });
    }
    await expect(change('bogus')).rejects.toThrow(/deck_domain_changes_reason_chk/);

    // down refuses while a domain exists
    await expect(rollbackLatest(t.pool)).rejects.toThrow(/deck_domains/);

    // deleting the domain cascades
    await q(`DELETE FROM deck_domains WHERE id = $1`, [dom.id]);
    expect(await count('magic_links')).toBe(0);
    expect(await count('push_subscriptions')).toBe(0);
    expect(Number((await q(`SELECT count(*) AS n FROM sessions`)).rows[0].n)).toBe(1);

    // deleting the deck cascades the domain
    const d2 = await mkDeck();
    await mkDomain(d2);
    await q(`DELETE FROM decks WHERE id = $1`, [d2]);
    expect(await count('deck_domains')).toBe(0);

    // round trip
    expect(await rollbackLatest(t.pool)).toBe(TAG);
    const gone = await q(
      `SELECT to_regclass('deck_domains') AS a, to_regclass('deck_domain_changes') AS b`,
    );
    expect(gone.rows[0]).toEqual({ a: null, b: null });
    const col = await q(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'sessions' AND column_name = 'domain_id'`,
    );
    expect(col.rowCount).toBe(0);
    const vals = await q(`SELECT unnest(enum_range(null::magic_link_purpose))::text AS v`);
    expect(vals.rows.map((r) => r.v)).toEqual(['sign_in', 'invite']);
    await runMigrations(t.pool);
    expect(await getLatestMigrationTag(t.pool)).toBe('0048_second_step');
  });
});
