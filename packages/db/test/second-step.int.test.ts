import { describe, it, expect } from 'vitest';
import { runMigrations } from '../src/migrations';
import { createAccountUser } from './factories';
import { withTestDb } from './db-fixture';

const HASH = 'a'.repeat(64);

describe('0048_second_step (072)', () => {
  const t = withTestDb({ template: false });
  const q = (sql: string, args: unknown[] = []) => t.pool.query(sql, args);

  it('enforces its constraints and cascades', async () => {
    await runMigrations(t.pool);
    const user = (await createAccountUser(t.db)).id;
    const session = (
      await q(
        `INSERT INTO sessions (user_id, token_hash, kind, expires_at) VALUES ($1, 'h', 'cookie', now()) RETURNING id`,
        [user],
      )
    ).rows[0].id;
    const deck = (
      await q(
        `INSERT INTO decks (kind, slug, name, owner_account_id)
         SELECT 'shared', 'step', 'D', account_id FROM users WHERE id = $1 RETURNING id`,
        [user],
      )
    ).rows[0].id;
    const domain = (
      await q(
        `INSERT INTO deck_domains (deck_id, hostname, provider_id) VALUES ($1, 'd.example.test', 'cf1') RETURNING id`,
        [deck],
      )
    ).rows[0].id;

    const app = (columns: string, values: string) =>
      q(
        `INSERT INTO authenticator_apps (user_id, key_sealed, ${columns}) VALUES ($1, 'k', ${values})`,
        [user],
      );
    await expect(app('confirmed_at', 'now()')).rejects.toThrow(/confirmed_last_step/);
    await expect(app('wrong_in_a_row', '51')).rejects.toThrow(/wrong_in_a_row/);
    await app('confirmed_at, last_step', 'now(), 1');

    const passkey = (credential: string, count = 0) =>
      q(
        `INSERT INTO passkeys (user_id, credential_id, public_key, sign_count) VALUES ($1, $2, '\\x00', $3)`,
        [user, credential, count],
      );
    await expect(passkey('')).rejects.toThrow(/passkeys_credential_id_len/);
    await expect(passkey('c'.repeat(1401))).rejects.toThrow(/passkeys_credential_id_len/);
    await expect(passkey('c', -1)).rejects.toThrow(/passkeys_sign_count/);
    await passkey('c');
    await expect(passkey('c')).rejects.toThrow(/passkeys_credentialId_unique/);

    const code = (hash: string) =>
      q(`INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1, $2)`, [user, hash]);
    await expect(code('x')).rejects.toThrow(/code_hash_sha256/);
    await code(HASH);

    const challenge = (purpose: string) =>
      q(
        `INSERT INTO passkey_challenges (session_id, purpose, challenge, expires_at) VALUES ($1, $2, 'c', now())`,
        [session, purpose],
      );
    await expect(challenge('other')).rejects.toThrow(/passkey_challenges_purpose/);
    await challenge('verify');

    const device = (hash: string, domainId: string | null) =>
      q(
        `INSERT INTO remembered_devices (token_hash, user_id, domain_id, passed_at, expires_at)
         VALUES ($1, $2, $3, now(), now())`,
        [hash, user, domainId],
      );
    await expect(device('x', null)).rejects.toThrow(/token_hash_sha256/);
    await device(HASH, null);
    await device('b'.repeat(64), domain);

    await expect(
      q(
        `INSERT INTO magic_links (email, token_hash, purpose, expires_at, second_step_at)
         VALUES ('a@example.test', 't', 'sign_in', now(), now())`,
      ),
    ).rejects.toThrow(/magic_links_second_step_handoff/);

    const count = async (table: string) =>
      (await q(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
    await q(`DELETE FROM sessions WHERE id = $1`, [session]);
    expect(await count('passkey_challenges')).toBe(0);
    await q(`DELETE FROM deck_domains WHERE id = $1`, [domain]);
    expect(await count('remembered_devices')).toBe(1);
    await q(`DELETE FROM users WHERE id = $1`, [user]);
    for (const table of [
      'authenticator_apps',
      'passkeys',
      'recovery_codes',
      'remembered_devices',
    ]) {
      expect(await count(table)).toBe(0);
    }
  });
});
