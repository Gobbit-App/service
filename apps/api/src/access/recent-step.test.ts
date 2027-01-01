import { describe, expect, it } from 'vitest';
import { createRecentStep } from './recent-step';

const HOUR = 60 * 60_000;
const NOW = new Date('2027-01-01T12:00:00.000Z');
const ADMIN = 'admin@example.test';

const gate = (windowHours = 4) =>
  createRecentStep({
    windowHours,
    isAdmin: (user) => user.email === ADMIN,
    now: () => NOW,
  });

const passed = (ms: number | null, email = 'owner@example.test') => ({
  email,
  secondStepAt: ms === null ? null : new Date(NOW.getTime() - ms),
});

const refusal = (reason: 'not_set_up' | 'not_fresh') =>
  expect.objectContaining({
    status: 403,
    type: '/problems/second-step-required',
    extensions: { reason },
  });

describe('recent second step (D734)', () => {
  it.each([4, 1, 24])('passes up to the limit of a window of %i hours', (hours) => {
    const { require } = gate(hours);
    expect(() => require(passed(0))).not.toThrow();
    expect(() => require(passed(hours * HOUR))).not.toThrow();
    expect(() => require(passed(hours * HOUR + 1))).toThrow(refusal('not_fresh'));
  });

  it('answers `not_set_up` without a pass', () => {
    expect(() => gate().require(passed(null))).toThrow(refusal('not_set_up'));
  });

  it.each(['shared', 'communal'] as const)('asks for a sensitive change in a %s deck', (kind) => {
    const { forDeck } = gate();
    for (const email of ['owner@example.test', ADMIN]) {
      expect(() => forDeck(passed(HOUR, email), { kind }, true)).not.toThrow();
      expect(() => forDeck(passed(5 * HOUR, email), { kind }, true)).toThrow(refusal('not_fresh'));
      expect(() => forDeck(passed(null, email), { kind }, true)).toThrow(refusal('not_set_up'));
    }
  });

  it('asks an administrator for every change in a communal deck, and nobody else', () => {
    const { forDeck } = gate();
    const old = (email?: string) => passed(5 * HOUR, email);
    expect(() => forDeck(old(ADMIN), { kind: 'communal' }, false)).toThrow(refusal('not_fresh'));
    expect(() => forDeck(old(), { kind: 'communal' }, false)).not.toThrow();
    expect(() => forDeck(old(ADMIN), { kind: 'shared' }, false)).not.toThrow();
  });

  it('asks nothing in a personal deck', () => {
    const { forDeck } = gate();
    for (const email of ['owner@example.test', ADMIN]) {
      for (const at of [null, 5 * HOUR]) {
        expect(() => forDeck(passed(at, email), { kind: 'personal' }, true)).not.toThrow();
      }
    }
  });
});
