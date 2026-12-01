import { describe, expect, it } from 'vitest';
import { HttpError } from '../errors/http-errors';
import { checkPayload, createSurveysService, type SurveyLimits } from './surveys.service';

const limits: SurveyLimits = {
  answersMin: 2,
  answersMax: 10,
  answerMax: 100,
  deadlineMaxDays: 365,
};
const now = new Date('2026-01-01T00:00:00Z');
const base = { answers: ['a', 'b'], deadline: '2026-02-01T00:00:00Z', anonymous: true };
const run = (
  payload: object,
  o: { before?: object; hasResponses?: boolean; title?: string } = {},
) =>
  checkPayload(
    { title: o.title ?? 'Q?', payload },
    { before: o.before as never, limits, now, hasResponses: o.hasResponses ?? false },
  );

describe('surveys.checkPayload', () => {
  it('accepts a valid survey', () => expect(run(base).answers).toEqual(['a', 'b']));
  it('refuses an empty title', () => expect(() => run(base, { title: ' ' })).toThrow());
  it('refuses past and too-far deadlines', () => {
    expect(() => run({ ...base, deadline: '2025-01-01T00:00:00Z' })).toThrow(
      expect.objectContaining({ reason: 'deadline_past' }),
    );
    expect(() => run({ ...base, deadline: '2028-01-01T00:00:00Z' })).toThrow(
      expect.objectContaining({ reason: 'deadline_too_far' }),
    );
  });
  it('does not recheck an unchanged deadline', () => {
    const before = run(base);
    expect(run({ ...base, deadline: '2026-02-01T00:00:00Z' }, { before }).deadline).toBeTruthy();
    expect(() =>
      checkPayload(
        { title: 'Q', payload: base },
        { before, limits, now: new Date('2026-03-01'), hasResponses: false },
      ),
    ).not.toThrow();
  });
  it('locks fields once answered', () => {
    const before = run(base);
    const locked = { status: 409, reason: 'locked_field' };
    expect(() => run({ ...base, multi: true }, { before, hasResponses: true })).toThrow(
      expect.objectContaining(locked),
    );
    expect(() =>
      run({ ...base, deadline: '2026-01-15T00:00:00Z' }, { before, hasResponses: true }),
    ).toThrow(expect.objectContaining(locked));
    expect(() =>
      run(
        { ...base, deadline: '2026-03-01T00:00:00Z', resultsOpen: true },
        { before, hasResponses: true },
      ),
    ).not.toThrow();
    const open = run({ ...base, resultsOpen: true });
    expect(() => run(base, { before: open, hasResponses: true })).toThrow(
      expect.objectContaining(locked),
    );
  });
});

describe('surveys.respond', () => {
  const setup = (payload: object, over: { status?: string; now?: Date; dup?: boolean } = {}) => {
    const events: unknown[] = [];
    const inserted: unknown[] = [];
    const svc = createSurveysService({
      db: { transaction: (fn: (tx: unknown) => unknown) => fn({}) } as never,
      repo: {
        lockItem: async () => ({
          id: 'i',
          deckId: 'd',
          status: over.status ?? 'published',
          deletedAt: null,
          payload: { ...base, ...payload },
          now: over.now ?? now,
        }),
        usernameOf: async () => null,
        insertResponse: async (_tx: unknown, v: unknown) => {
          if (over.dup) throw new HttpError(409, 't', 'Conflict');
          inserted.push(v);
        },
      } as never,
      getItem: async () => ({ deckId: 'd' }) as never,
      decisions: { record: (_e: string, f: unknown) => events.push(f) } as never,
    });
    const actor = { user: { id: 'u' }, via: 'session', requestId: 'r' } as never;
    return { respond: (b: object) => svc.respond(actor, 'i', b as never), events, inserted };
  };

  it('stores sorted choices and logs accepted', async () => {
    const s = setup({ multi: true });
    await s.respond({ choices: [1, 0] });
    expect(s.inserted).toEqual([{ itemId: 'i', userId: 'u', choices: [0, 1], other: null }]);
    expect(s.events).toEqual([expect.objectContaining({ outcome: 'accepted' })]);
  });
  it.each([
    ['not_published', { status: 'archived' }, {}, { choices: [0] }],
    ['closed', { now: new Date('2026-03-01') }, {}, { choices: [0] }],
    ['invalid', {}, {}, { choices: [0, 1] }],
    ['invalid', {}, {}, { choices: [5] }],
    ['invalid', {}, {}, { choices: [], other: 'x' }],
    ['username_required', {}, { anonymous: false }, { choices: [0] }],
  ])('refuses %s', async (reason, over, payload, body) => {
    const s = setup(payload, over);
    await expect(s.respond(body)).rejects.toBeTruthy();
    expect(s.events).toEqual([expect.objectContaining({ outcome: 'refused', reason })]);
    expect(s.inserted).toEqual([]);
  });
  it('logs already_answered', async () => {
    const s = setup({}, { dup: true });
    await expect(s.respond({ choices: [0] })).rejects.toBeTruthy();
    expect(s.events).toEqual([expect.objectContaining({ reason: 'already_answered' })]);
  });
});
