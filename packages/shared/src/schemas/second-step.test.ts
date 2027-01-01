import { describe, expect, it } from 'vitest';
import { passkeyAnswerSchema, secondStepCodeSchema } from './second-step';

describe('second step bodies', () => {
  it('trims the code, defaults remember off and enforces the length', () => {
    expect(secondStepCodeSchema.parse({ code: ' 123456 ' })).toEqual({
      code: '123456',
      remember: false,
    });
    expect(secondStepCodeSchema.safeParse({ code: ' 12345 ' }).success).toBe(false);
    expect(secondStepCodeSchema.safeParse({ code: 'a'.repeat(33) }).success).toBe(false);
  });

  it("keeps the browser's credential and limits its id and the body", () => {
    const ok = (credential: object) => passkeyAnswerSchema.safeParse({ credential });
    expect(ok({ id: 'abc_-x', response: { x: 'y' } }).data?.credential).toEqual({
      id: 'abc_-x',
      response: { x: 'y' },
    });
    expect(ok({ id: '' }).success).toBe(false);
    expect(ok({ id: 'a+b/' }).success).toBe(false);
    expect(ok({ id: 'a'.repeat(1401) }).success).toBe(false);
    expect(ok({ id: 'abc', response: 'x'.repeat(16 * 1024) }).success).toBe(false);
  });
});
