import { describe, expect, it } from 'vitest';
import { itemSchema, type Item } from '@gobbit/shared';
import { json, setupApiTest } from './helpers';

const ctx = setupApiTest();

const send = (method: string, path: string, body?: unknown) =>
  ctx.app.request(path, {
    method,
    headers: ctx.as(),
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Create, edit the payload, read back: what was written is what is stored. */
async function createThenEdit(type: string, before: object, after: object): Promise<Item> {
  const created = await send('POST', '/decks/scratch/items', {
    type,
    title: `${type} edit`,
    payload: before,
  });
  expect(created.status).toBe(201);
  const item = itemSchema.parse(await json(created));
  expect(item.payload).toMatchObject(before);

  const patched = await send('PATCH', `/items/${item.id}`, { payload: after });
  expect(patched.status).toBe(200);

  const read = await send('GET', `/items/${item.id}`);
  expect(read.status).toBe(200);
  const stored = itemSchema.parse(await json(read));
  expect(stored.payload).toMatchObject(after);
  return stored;
}

describe('payload edits by card type', () => {
  it('calc: fields, expression and result label', async () => {
    await createThenEdit(
      'calc',
      { fields: [{ key: 'a', label: 'A', default: 1 }], expression: 'a * 2', resultLabel: 'Out' },
      {
        fields: [
          { key: 'a', label: 'A', default: 3 },
          { key: 'b', label: 'B', unit: 'g', default: 4 },
        ],
        expression: 'a * b',
        resultLabel: 'Total',
      },
    );
  });

  it('calc: an expression naming a missing field is refused and nothing changes', async () => {
    const before = {
      fields: [{ key: 'a', label: 'A', default: 1 }],
      expression: 'a',
      resultLabel: 'Out',
    };
    const item = await createThenEdit('calc', before, before);
    const res = await send('PATCH', `/items/${item.id}`, {
      payload: { ...before, expression: 'a * missing' },
    });
    expect(res.status).toBe(400);
    expect((await json(await send('GET', `/items/${item.id}`))).payload).toMatchObject(before);
  });

  it('table: columns and rows', async () => {
    await createThenEdit(
      'table',
      { columns: ['a', 'b'], rows: [['1', '2']] },
      {
        columns: ['b', 'a', 'c'],
        rows: [
          ['2', '1', ''],
          ['4', '3', '5'],
        ],
      },
    );
  });

  it('reminder: deadline, notice and who can dismiss move reveal_at', async () => {
    const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    const stored = await createThenEdit(
      'reminder',
      {
        deadline: at(3),
        showBefore: { amount: 1, unit: 'days' },
        dismiss: { mode: 'writers', userIds: [] },
        timeZone: 'UTC',
      },
      {
        deadline: at(10),
        showBefore: { amount: 6, unit: 'hours' },
        dismiss: { mode: 'me', userIds: [] },
        timeZone: 'UTC',
      },
    );
    const { rows } = await ctx.t.pool.query<{ reveal_at: Date }>(
      'SELECT reveal_at FROM items WHERE id = $1',
      [stored.id],
    );
    const deadline = new Date((stored.payload as { deadline: string }).deadline).getTime();
    expect(rows[0]!.reveal_at.getTime()).toBe(deadline - 6 * 3_600_000);
  });
});
