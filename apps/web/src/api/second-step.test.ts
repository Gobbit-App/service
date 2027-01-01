import { afterEach, describe, expect, it, vi } from 'vitest';

const post = vi.hoisted(() => vi.fn());
vi.mock('./client', async (original) => ({
  ...(await original<typeof import('./client')>()),
  api: { POST: post },
}));
const { confirmApp } = await import('./second-step');

const answer = (status: number, headers: Record<string, string> = {}) =>
  post.mockResolvedValue({
    error: { type: '/problems/x' },
    response: new Response(null, { status, headers }),
  });

describe('confirmApp (072)', () => {
  afterEach(() => vi.useRealTimers());

  it('says when to try again after a 429', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    answer(429, { 'Retry-After': '60' });
    await expect(confirmApp('123456')).rejects.toMatchObject({
      status: 429,
      problem: { retryAt: 1_060_000 },
    });
  });

  it('passes other failures on', async () => {
    answer(422);
    await expect(confirmApp('123456')).rejects.toMatchObject({
      status: 422,
      problem: { type: '/problems/x' },
    });
  });
});
