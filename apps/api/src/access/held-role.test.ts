import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));

/** D721: who needs the stored role instead of the role in force; a new caller needs a reason there. */
const REQUIRED = [
  'access/inviter.ts',
  'ingest/sharer-role.ts',
  'repositories/invite-links.repo.ts',
  'services/auth.service.ts',
  'services/public-pages.service.ts',
];
/** Listed in D721 too, but may read the stored role without the function. */
const ALLOWED = [...REQUIRED, 'access/authorize.ts', 'repositories/reminders.repo.ts'];

/** An import of the function (aliases included) or a call; the `heldRole` property is neither. */
const USES = /import[^;]*\bheldRole\b[^;]*\/authorize['"]|\bheldRole\s*\(/;

const callers = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  .filter((f) => USES.test(readFileSync(join(SRC, f), 'utf8')))
  .map((f) => relative(SRC, join(SRC, f)));

describe('heldRole callers (D721)', () => {
  it('are only the ones D721 lists', () => {
    expect(callers.filter((f) => !ALLOWED.includes(f))).toEqual([]);
  });

  it('include every caller that asks about the stored role', () => {
    expect(REQUIRED.filter((f) => !callers.includes(f))).toEqual([]);
  });
});
