import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requests, respond } from '../test/api-mock';
import { makeCategory, makeDeck, makeItem } from '../test/fixtures';
import { renderInRouter } from '../test/render-in-router';
import type { CreatableType } from './creatable-types';

/** Reminder, event and survey saved through the whole editor, not only their field components. */

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
vi.mock('./rich/RichBodyEditor', () => import('../test/rich-editor-mock'));
vi.mock('./drafts-store', async (importOriginal) => {
  const { memoryDraftsKv } = await import('../test/memory-drafts-kv');
  const kv = memoryDraftsKv();
  return { ...(await importOriginal<typeof import('./drafts-store')>()), idbDraftsKv: () => kv };
});
const { CardEditor } = await import('./CardEditor');

const deck = makeDeck({ slug: 'family' });
const categories = [makeCategory({ id: 'cat-general', slug: 'general', isDefault: true })];

const instant = (local: string) => new Date(local).toISOString();
const set = async (label: string, value: string) =>
  fireEvent.change(await screen.findByLabelText(label), { target: { value } });

async function create(type: CreatableType) {
  respond.mockResolvedValue(makeItem());
  await renderInRouter(
    <CardEditor
      backHref="/d/family"
      mode="create"
      deck={deck}
      type={type}
      categories={categories}
      onTypeChange={vi.fn()}
    />,
  );
  await set('Title', 'T');
}

async function savedBody(): Promise<unknown> {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  const posted = () => requests.mock.calls.find(([r]) => r === 'POST /decks/{id}/items');
  await waitFor(() => expect(posted()).toBeDefined());
  return (posted()![1] as { body: unknown }).body;
}

beforeEach(() => {
  respond.mockReset();
  requests.mockReset();
});

describe('CardEditor: create by type', () => {
  it('saves a reminder with its deadline and notice', async () => {
    await create('reminder');
    await set('Deadline', '2030-06-15T10:30');
    await set('Show before amount', '2');
    await set('Show before unit', 'days');

    expect(await savedBody()).toMatchObject({
      type: 'reminder',
      payload: { deadline: instant('2030-06-15T10:30'), showBefore: { amount: 2, unit: 'days' } },
    });
  });

  it('saves an event with its start and location', async () => {
    await create('event');
    await set('Starts', '2030-06-15T10:30');
    await set('Where (optional)', 'Town hall');

    expect(await savedBody()).toMatchObject({
      type: 'event',
      payload: { start: instant('2030-06-15T10:30'), location: 'Town hall', allDay: false },
    });
  });

  it('saves a survey with its answers and no deadline', async () => {
    await create('survey');
    await set('Answer 1', 'Pizza');
    await set('Answer 2', 'Falafel');
    fireEvent.click(screen.getByLabelText('No deadline'));

    expect(await savedBody()).toMatchObject({
      type: 'survey',
      payload: { answers: ['Pizza', 'Falafel'], noDeadline: true, deadline: null },
    });
  });
});
