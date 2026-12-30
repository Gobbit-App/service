import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { makeItem } from '../test/fixtures';
import { renderWithClient } from '../test/render';

let language: Language = 'en';
vi.mock('../i18n/reader-frame', () => ({ useFrameLanguage: () => language }));
vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { Card } = await import('./Card');

const reactions = { like: { count: 3, mine: true }, useful: { count: 0, mine: false } };

function renderCard(item: Partial<Item> = {}, preview = false) {
  return renderWithClient(
    <Card
      item={makeItem({ id: 'i1', reactions, ...item })}
      deckSlug="family"
      categories={[]}
      actions={false}
      preview={preview}
    />,
  );
}

const writes = () =>
  requests.mock.calls.filter(([request]) => request.includes('/items/{id}/reactions/{kind}'));

describe('CardReactions (066)', () => {
  beforeEach(() => {
    language = 'en';
    requests.mockClear();
    respond.mockReset();
    respond.mockReturnValue(new Promise(() => undefined));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['without reactions', { reactions: undefined }, false],
    ['on a proposed card', { status: 'proposed' }, false],
    ['on an archived card', { status: 'archived' }, false],
    ['in the editor preview', {}, true],
  ] as const)('draws nothing %s', (_case, item, preview) => {
    renderCard(item, preview);
    expect(screen.queryByRole('group', { name: 'Reactions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Like|Useful)/ })).not.toBeInTheDocument();
  });

  it('names each button by its word and total, shows no zero and exposes pressed', async () => {
    renderCard();
    const like = await screen.findByRole('button', { name: 'Like 3' });
    const useful = await screen.findByRole('button', { name: 'Useful' });
    expect(like).toHaveAttribute('aria-pressed', 'true');
    expect(useful).toHaveAttribute('aria-pressed', 'false');
    expect(useful).not.toHaveTextContent('0');
    const group = screen.getByRole('group', { name: 'Reactions' });
    expect(group).toContainElement(like);
    expect(group).toContainElement(useful);
  });

  it.each([
    ['fit', 300, false],
    ['do not fit', 150, true],
  ])('hides both words only when the buttons %s', async (_case, rowWidth, compact) => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 100, 44),
    );
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(rowWidth);
    renderCard();
    const group = await screen.findByRole('group', { name: 'Reactions' });
    expect(group.classList.contains('button-row--tight')).toBe(compact);
    expect(screen.getByRole('button', { name: 'Like 3' })).toBeInTheDocument();
  });

  it('adds a reaction that is not mine and removes one that is', async () => {
    renderCard();
    await userEvent.click(await screen.findByRole('button', { name: 'Useful' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Like 3' }));
    await vi.waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()).toMatchObject([
      ['PUT /items/{id}/reactions/{kind}', { params: { path: { id: 'i1', kind: 'useful' } } }],
      ['DELETE /items/{id}/reactions/{kind}', { params: { path: { id: 'i1', kind: 'like' } } }],
    ]);
  });

  it('uses Hebrew words on a Hebrew deck', async () => {
    language = 'he';
    renderCard();
    expect(await screen.findByRole('button', { name: 'אהבתי 3' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'שימושי' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'תגובות לכרטיס' })).toBeInTheDocument();
  });

  it('stays visible offline, says why and does not act', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderCard();
    const useful = await screen.findByRole('button', { name: 'Useful' });
    expect(useful).toHaveAttribute('aria-disabled', 'true');
    expect(useful).toHaveAttribute('data-tip', 'Useful — needs a connection');
    await userEvent.click(useful);
    expect(writes()).toHaveLength(0);
  });

  it('ignores a second press while saving and keeps focus', async () => {
    let settle: (state: unknown) => void = () => undefined;
    respond.mockReturnValueOnce(new Promise((resolve) => (settle = resolve)));
    renderCard();
    const useful = await screen.findByRole('button', { name: 'Useful' });
    await userEvent.click(useful);
    await userEvent.click(useful);
    expect(useful).toHaveFocus();
    expect(useful).not.toBeDisabled();
    // The mutation scope queues a second write until the first settles, so settle before counting.
    settle({ count: 1, mine: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(writes()).toHaveLength(1);
  });
});
