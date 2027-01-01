import { describe, expect, it } from 'vitest';
import { authenticatorApps, deckDomains, passkeys } from '@gobbit/db';
import { createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { generateToken, hashToken } from '../src/lib/tokens';
import { createSecondStepRepo } from '../src/repositories/second-step.repo';
import { createSessionsRepo } from '../src/repositories/sessions.repo';
import { setupApiTest } from './helpers';

/** 072 (D719, D733): what the session lookup reads, and what ending sessions takes with it. */
describe('second step on sessions', () => {
  const ctx = setupApiTest();

  const lookup = async (token: string) =>
    (await createSessionsRepo(ctx.t.db).findActiveByTokenHash(hashToken(token), new Date()))!.user;

  it('reads hasMethod from a confirmed app or a passkey, stepPassed from the session', async () => {
    const db = ctx.t.db;
    const app = await createAccountUser(db);
    const key = await createAccountUser(db);
    const a = await openSession(db, app, { kind: 'cookie', secondStepAt: null });
    const k = await openSession(db, key, { kind: 'cookie' });
    await db.insert(authenticatorApps).values({ userId: app.id, keySealed: 'sealed' });

    expect(await lookup(a.token)).toMatchObject({
      secondStepAt: null,
      hasMethod: false,
      stepPassed: false,
    });
    await createSecondStepRepo(db).confirmApp(app.id, 1, new Date());
    expect((await lookup(a.token)).hasMethod).toBe(true);
    expect((await lookup(k.token)).hasMethod).toBe(false);

    await db
      .insert(passkeys)
      .values({ userId: key.id, credentialId: 'cred', publicKey: Buffer.from('k') });
    expect((await lookup(k.token)).hasMethod).toBe(true);

    const at = new Date();
    await ctx.t.pool.query('update sessions set second_step_at = $1 where id = $2', [
      at,
      a.session.id,
    ]);
    expect(await lookup(a.token)).toMatchObject({ secondStepAt: at, stepPassed: true });
  });

  it('forgets the devices of the domain, or of the person, with the sessions', async () => {
    const db = ctx.t.db;
    const sessions = createSessionsRepo(db);
    const user = await createAccountUser(db);
    const other = await createAccountUser(db);
    const deck = await createDeck(db, ctx.world.owner);
    const [domain] = await db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: 's.deck.test', status: 'active', providerId: 'p-s' })
      .returning();
    const device = (userId: string, domainId: string | null) =>
      createSecondStepRepo(db).addDevice({
        tokenHash: hashToken(generateToken()),
        userId,
        domainId,
        passedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      });
    await openSession(db, user, { kind: 'cookie' });
    await openSession(db, user, { kind: 'cookie', domainId: domain.id });
    await device(user.id, null);
    await device(user.id, domain.id);
    await device(other.id, null);

    expect(await sessions.revokeForDomain(domain.id, new Date())).toEqual({
      sessions: 1,
      devices: 1,
    });
    expect(await sessions.revokeAllForUser(user.id, new Date())).toEqual({
      sessions: 1,
      devices: 1,
    });
    expect(await createSecondStepRepo(db).countDevices(other.id, new Date())).toBe(1);
  });
});
