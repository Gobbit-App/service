import { describe, expect, it } from 'vitest';
import type { UserRow } from '@gobbit/db';
import { createAccountUser } from '@gobbit/db/test';
import { json, setupApiTest } from './helpers';

describe('reader language on /me (061)', () => {
  const ctx = setupApiTest();

  async function freshUser(): Promise<UserRow> {
    const user = await createAccountUser(ctx.t.db);
    await ctx.sessionFor(user);
    return user;
  }

  const getMe = async (headers: Record<string, string>) =>
    json(await ctx.app.request('/me', { headers }));

  const put = (headers: Record<string, string>, body: unknown) =>
    ctx.app.request('/me/reader-language', {
      method: 'PUT',
      headers,
      body: JSON.stringify(body),
    });

  it('reads as en when never set (FR-004)', async () => {
    const user = await freshUser();
    expect((await getMe(ctx.as(user.email))).readerLanguage).toBe('en');
  });

  it('saves the choice and another session of the same user reads it (FR-006)', async () => {
    const user = await freshUser();
    const first = ctx.as(user.email);
    await ctx.sessionFor(user);
    const second = ctx.as(user.email);
    expect(second.Authorization).not.toBe(first.Authorization);

    const res = await put(first, { language: 'he' });
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ language: 'he' });
    expect((await getMe(second)).readerLanguage).toBe('he');
  });

  it('answers the same when the value is unchanged', async () => {
    const user = await freshUser();
    for (let i = 0; i < 2; i++) {
      const res = await put(ctx.as(user.email), { language: 'he' });
      expect(res.status).toBe(200);
      expect(await json(res)).toEqual({ language: 'he' });
    }
  });

  it('rejects an unknown language and extra keys', async () => {
    const user = await freshUser();
    for (const body of [{ language: 'fr' }, { language: 'he', userId: user.id }]) {
      expect((await put(ctx.as(user.email), body)).status).toBe(400);
    }
    expect((await getMe(ctx.as(user.email))).readerLanguage).toBe('en');
  });

  it('rejects anonymous callers', async () => {
    expect((await put(ctx.anon(), { language: 'he' })).status).toBe(401);
  });
});
