import { describe, expect, it, vi } from 'vitest';
import type { MemberRole } from '@gobbit/shared';
import type { Actor } from '../types';
import { createItemCreateLimit } from './item-create-limit';

const env = {
  ITEM_CREATE_PER_USER_PER_MINUTE: 2,
  ITEM_CREATE_PER_ADMIN_PER_MINUTE: 30,
  ITEM_CREATE_PER_USER_PER_HOUR: 50,
  ITEM_CREATE_PER_ADMIN_PER_HOUR: 500,
};
const ACTOR = { user: { id: 'u1' }, via: 'session', requestId: 'req-1' } as unknown as Actor;
const COMMUNAL = { id: 'd1', kind: 'communal' } as const;
const SHARED = { id: 'd2', kind: 'shared' } as const;

function setup({ platformAdmin = false } = {}) {
  let at = new Date('2027-01-01T10:00:00Z');
  const check = vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  const decisions = { record: vi.fn() };
  const enforce = createItemCreateLimit({
    env,
    rateLimits: { check },
    isPlatformAdmin: () => platformAdmin,
    decisions: decisions as never,
    now: () => at,
  });
  return { enforce, check, decisions, advance: (ms: number) => (at = new Date(+at + ms)) };
}

/** How many creates pass before the first refusal. */
async function allowed(
  enforce: ReturnType<typeof setup>['enforce'],
  deck: typeof COMMUNAL | typeof SHARED,
  role: MemberRole,
): Promise<number> {
  for (let n = 0; ; n++) {
    try {
      await enforce(ACTOR, deck, role);
    } catch (err) {
      expect(err).toMatchObject({ status: 429 });
      return n;
    }
  }
}

describe('createItemCreateLimit', () => {
  it.each([
    ['an editor of a communal deck', COMMUNAL, 'editor', false, 2, 50],
    ['a maintainer of a communal deck', COMMUNAL, 'maintainer', false, 30, 500],
    ['an owner of a communal deck', COMMUNAL, 'owner', false, 30, 500],
    ['an owner of a shared deck', SHARED, 'owner', false, 2, 50],
    ['a platform admin anywhere', SHARED, 'editor', true, 30, 500],
  ] as const)('%s', async (_who, deck, role, platformAdmin, perMinute, perHour) => {
    const { enforce, check } = setup({ platformAdmin });
    expect(await allowed(enforce, deck, role)).toBe(perMinute);
    // The refused attempt never reached the database.
    expect(check).toHaveBeenCalledTimes(perMinute);
    expect(check).toHaveBeenCalledWith('item-create:user:u1', perHour);
  });

  it('keeps one count per person across decks and lifts with the minute', async () => {
    const { enforce, decisions, advance } = setup();
    await enforce(ACTOR, COMMUNAL, 'owner');
    await enforce(ACTOR, COMMUNAL, 'owner');
    await expect(enforce(ACTOR, SHARED, 'owner')).rejects.toMatchObject({ status: 429 });
    expect(decisions.record).toHaveBeenCalledWith(
      'rate_limit.refused',
      expect.objectContaining({
        outcome: 'refused',
        reason: 'per_user',
        bucket: 'item_create_minute',
        actorId: 'u1',
        requestId: 'req-1',
      }),
    );
    advance(60_000);
    await expect(enforce(ACTOR, SHARED, 'owner')).resolves.toBeUndefined();
  });

  it('refuses and records over the hourly limit', async () => {
    const { enforce, check, decisions } = setup();
    check.mockResolvedValue({ allowed: false, retryAfterSeconds: 900 });
    await expect(enforce(ACTOR, SHARED, 'owner')).rejects.toMatchObject({ status: 429 });
    expect(decisions.record).toHaveBeenCalledWith(
      'rate_limit.refused',
      expect.objectContaining({ bucket: 'item_create_hour', retryAfterSec: 900 }),
    );
  });
});
