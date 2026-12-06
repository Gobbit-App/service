import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { googleSignIns, users } from '@gobbit/db';
import { createAccountUser, withTestDb } from '@gobbit/db/test';
import {
  createGoogleSignInRepo,
  GOOGLE_ATTEMPT_TTL_MS,
} from '../src/repositories/google-sign-in.repo';

describe('google sign-in repository (058)', () => {
  const t = withTestDb();
  const repo = () => createGoogleSignInRepo(t.db);
  const attempt = (h: string) => ({ stateHash: h, nonce: 'n', codeVerifier: 'v' });
  const sub = () => `sub-${crypto.randomUUID()}`;
  const softDelete = (id: string) =>
    t.db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, id));

  it('consumes an attempt once', async () => {
    const now = new Date();
    await repo().createAttempt({ ...attempt('once'), next: '/d/x' }, now);
    expect((await repo().consumeAttempt('once', new Date()))?.next).toBe('/d/x');
    expect(await repo().consumeAttempt('once', new Date())).toBeNull();
  });

  it('refuses an expired or unknown attempt', async () => {
    const now = new Date();
    await repo().createAttempt(attempt('late'), now);
    const later = new Date(now.getTime() + GOOGLE_ATTEMPT_TTL_MS + 1);
    expect(await repo().consumeAttempt('late', later)).toBeNull();
    expect(await repo().consumeAttempt('nope', now)).toBeNull();
  });

  it('cleans up attempts expired over a day ago', async () => {
    const now = new Date();
    await repo().createAttempt(attempt('old'), new Date(now.getTime() - 3 * 86_400_000));
    await repo().createAttempt(attempt('fresh'), now);
    const rows = await t.db.select().from(googleSignIns).where(eq(googleSignIns.stateHash, 'old'));
    expect(rows).toHaveLength(0);
    expect(await repo().consumeAttempt('fresh', new Date())).not.toBeNull();
  });

  it('subject lookup ignores soft-deleted users', async () => {
    const u = await createAccountUser(t.db);
    const s = sub();
    await repo().linkIdentity(u.id, s);
    expect((await repo().findIdentityBySubject(s))?.user.id).toBe(u.id);
    expect((await repo().findIdentityByUser(u.id))?.subject).toBe(s);
    await softDelete(u.id);
    expect(await repo().findIdentityBySubject(s)).toBeNull();
  });

  it('link replaces a deleted owner but not a live one', async () => {
    const a = await createAccountUser(t.db);
    const b = await createAccountUser(t.db);
    const c = await createAccountUser(t.db);
    const s = sub();
    await repo().linkIdentity(a.id, s);
    expect(await repo().linkIdentity(a.id, s)).toBeNull();
    expect(await repo().linkIdentity(b.id, s)).toBeNull();
    await softDelete(a.id);
    expect((await repo().linkIdentity(b.id, s))?.userId).toBe(b.id);
    expect((await repo().findIdentityBySubject(s))?.user.id).toBe(b.id);
    expect(await repo().findIdentityByUser(a.id)).toBeNull();
    expect(await repo().linkIdentity(c.id, s)).toBeNull();
  });

  it('refuses a second subject for a user', async () => {
    const u = await createAccountUser(t.db);
    await repo().linkIdentity(u.id, sub());
    await expect(repo().linkIdentity(u.id, sub())).rejects.toThrow();
  });
});
