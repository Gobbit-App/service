import { describe, expect, it, vi } from 'vitest';
import type { CloudflareClient } from '../domains/cloudflare';
import { createDomainsService } from './domains.service';

const row = (status: 'pending' | 'active' | 'failed') => ({
  id: 'd1',
  deckId: 'deck1',
  hostname: 'a.example.com',
  status,
  providerId: 'p1',
});

function setup(status: 'pending' | 'active' | 'failed', cfGet: unknown) {
  const changes: Record<string, unknown>[] = [];
  const updateStatus = vi.fn(async (_id: string, s: string) => ({ ...row(status), status: s }));
  const record = vi.fn();
  const svc = createDomainsService({
    cloudflare: { get: vi.fn(async () => cfGet) } as unknown as CloudflareClient,
    domains: { findById: async () => row(status) } as never,
    decks: {} as never,
    recordedProviderIds: async () => new Set(),
    transaction: (fn) =>
      fn({
        domains: { updateStatus } as never,
        sessions: { revokeForDomain: async () => ({ sessions: 1, devices: 2 }) },
        magicLinks: { expireUnusedForDomain: async () => 0 },
        inviteLinks: { revokeOpenForDeckSince: async () => 0 },
        recordChange: async (r) => void changes.push(r),
      }),
    mainHost: 'gobbit.test',
    decisions: { record } as never,
  });
  return { svc, changes, updateStatus, record };
}
const ok = (status: string, sslStatus: string) => ({
  ok: true,
  value: { id: 'p1', hostname: 'a.example.com', status, sslStatus },
});
const ctx = { requestId: 'r1' };

describe('domains.check status rule (D603, D615)', () => {
  it.each([
    ['pending', ok('active', 'active'), 'active', 'activated'],
    ['active', ok('moved', 'active'), 'failed', 'failed'],
    ['active', ok('deleted', 'active'), 'failed', 'failed'],
    ['active', ok('blocked', 'active'), 'failed', 'failed'],
    ['active', { ok: false, error: 'not_found' }, 'failed', 'failed'],
  ] as const)('%s + %j -> %s with audit', async (from, cf, to, reason) => {
    const { svc, changes, record } = setup(from, cf);
    await svc.check('d1', ctx);
    expect(changes).toEqual([
      expect.objectContaining({ fromStatus: from, toStatus: to, reason, providerId: 'p1' }),
    ]);
    if (to === 'failed') {
      expect(record).toHaveBeenCalledWith(
        'domain.sessions_ended',
        expect.objectContaining({ sessionsEnded: 1, devicesForgotten: 2 }),
      );
    }
    expect(record).toHaveBeenCalledWith(
      'domain.check',
      expect.objectContaining({ outcome: 'changed', toStatus: to }),
    );
  });

  it.each([
    ['pending', ok('pending', 'pending_validation')],
    ['pending', ok('active', 'pending_validation')],
    ['active', ok('active', 'active')],
    ['failed', ok('active', 'active')],
  ] as const)('%s + %j changes nothing', async (from, cf) => {
    const { svc, changes, updateStatus } = setup(from, cf);
    await svc.check('d1', ctx);
    expect(changes).toEqual([]);
    expect(updateStatus).not.toHaveBeenCalled();
  });

  it.each([['network, timeout or 5xx', { ok: false, error: 'provider_error' }]] as const)(
    '%s on an active domain changes nothing and logs error',
    async (_n, cf) => {
      const { svc, changes, record } = setup('active', cf);
      await svc.check('d1', ctx);
      expect(changes).toEqual([]);
      expect(record).toHaveBeenCalledWith(
        'domain.check',
        expect.objectContaining({ outcome: 'error' }),
      );
    },
  );
});
