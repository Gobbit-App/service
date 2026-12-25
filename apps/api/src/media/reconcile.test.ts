import { describe, expect, it } from 'vitest';
import { ownUploads, parseReconcileArgs, unrecorded } from './reconcile';

describe('parseReconcileArgs', () => {
  it('is a dry run by default', () => {
    expect(parseReconcileArgs([])).toEqual({ delete: false });
  });

  it('deletes only with an explicit --delete', () => {
    expect(parseReconcileArgs(['--delete'])).toEqual({ delete: true });
  });

  it('refuses unknown arguments', () => {
    expect(() => parseReconcileArgs(['--delet'])).toThrow(/unknown argument/);
  });
});

describe('unrecorded', () => {
  it('keeps listed ids without a row, once each', () => {
    expect(unrecorded(['a', 'b', 'a', 'c'], new Set(['b']))).toEqual(['a', 'c']);
  });
});

describe('ownUploads', () => {
  const listed = ['gobbit/items/d/a', 'gobbit/prod/items/d/b', 'gobbit/staging/ingest/d/c'];

  it("never includes another environment's files, even under a nested root", () => {
    expect(ownUploads(listed, 'gobbit')).toEqual(['gobbit/items/d/a']);
    expect(ownUploads(listed, 'gobbit/prod')).toEqual(['gobbit/prod/items/d/b']);
    expect(ownUploads(listed, 'gobbit/staging')).toEqual(['gobbit/staging/ingest/d/c']);
  });
});
