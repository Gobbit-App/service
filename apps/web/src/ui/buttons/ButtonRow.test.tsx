import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { ButtonRow, equalRowFits } from './ButtonRow';

afterEach(() => vi.restoreAllMocks());

describe('equalRowFits', () => {
  it.each([
    ['as wide as the widest, exactly', [100, 60], 208, true],
    ['one short button does not make room for a long one', [100, 60], 180, false],
    ['no buttons', [], 0, true],
  ])('%s', (_case, widths, available, fits) => {
    expect(equalRowFits(widths, 8, available)).toBe(fits);
  });
});

describe('ButtonRow', () => {
  it('turns into a column when a label grows, and back', () => {
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(250);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return new DOMRect(0, 0, (this.textContent ?? '').length * 10, 44);
    });
    const row = (label: string) => (
      <ButtonRow role="group" aria-label="Actions">
        <Button icon="check" label={label} />
        <Button icon="close" label="Cancel" />
      </ButtonRow>
    );
    const { rerender } = render(row('Save'));
    const group = screen.getByRole('group', { name: 'Actions' });
    expect(group).not.toHaveClass('button-row--tight');
    rerender(row('Dismiss without marking done'));
    expect(group).toHaveClass('button-row--tight');
    rerender(row('Save'));
    expect(group).not.toHaveClass('button-row--tight');
  });
});
