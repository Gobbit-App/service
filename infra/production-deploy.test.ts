import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./production-deploy.sh', import.meta.url));

describe('production-deploy.sh', () => {
  // The argument is whatever the deploy key's holder sent; nothing may run before it is checked.
  it.each(['', 'main', 'a'.repeat(39), `${'a'.repeat(40)}; id`, `${'a'.repeat(40)}\nid`, '--help'])(
    'refuses %j',
    (arg) => {
      const res = spawnSync('bash', [script, arg], { env: { PATH: process.env.PATH } });
      expect(res.status).toBe(2);
      expect(res.stderr.toString()).toMatch(/^usage:/);
    },
  );
});
