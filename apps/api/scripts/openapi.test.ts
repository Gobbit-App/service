import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import type { Db } from '@gobbit/db';
import { createApp } from '../src/app';
import { parseEnv } from '../src/env';
import { MemoryMailer } from '../src/mail/memory-mailer';

/** 050 FR-002: nothing in the API can switch smart share on; it is only read on `/me` and opted out of per share on `/ingest`. */
describe('OpenAPI document', () => {
  it('has smartShare only on the /me answer, the /ingest request and the job it echoes', async () => {
    const app = createApp({
      db: {} as unknown as Db,
      pool: {} as unknown as pg.Pool,
      env: parseEnv({ NODE_ENV: 'test', DATABASE_URL: 'postgres://stub@localhost:5432/stub' }),
      mailer: new MemoryMailer(),
    });
    const res = await app.request('/openapi.json', { headers: { host: 'localhost' } });
    expect(res.ok).toBe(true);
    const doc = (await res.json()) as { paths: Record<string, unknown> };
    // A property is a quoted key; the `no_smart_share` fallback value is not.
    const withProperty = Object.entries(doc.paths)
      .filter(([, operations]) => /"smart_?share"\s*:/i.test(JSON.stringify(operations)))
      .map(([path]) => path)
      .sort();
    expect(withProperty).toEqual(['/ingest', '/ingest/{id}', '/me']);
    expect(JSON.stringify(doc.paths['/ingest'])).toContain('"smartShare":{"type":"boolean"');
  });
});
