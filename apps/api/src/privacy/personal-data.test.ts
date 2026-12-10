import { getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import * as schema from '@gobbit/db';
import { describe, expect, it } from 'vitest';
import { personalData } from './personal-data';

describe('personal data registry', () => {
  it('has an entry for every table in the schema and none extra', () => {
    const tables = Object.values(schema)
      .filter((v) => is(v, PgTable))
      .map((t) => getTableName(t as PgTable))
      .sort();
    expect(Object.keys(personalData).sort()).toEqual(tables);
  });
});
