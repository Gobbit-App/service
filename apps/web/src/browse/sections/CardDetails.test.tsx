import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { makeCategory, makeItem } from '../../test/fixtures';
import { CardDetails, NO_DETAILS_COPY } from './CardDetails';

const food = makeCategory({ id: 'c-food', slug: 'food', name: 'Food', isDefault: false });
const school = makeCategory({ id: 'c-school', slug: 'school', name: 'School', isDefault: false });

describe('CardDetails', () => {
  it('lists the extracted details grouped by kind', () => {
    const item = makeItem({
      id: 'i1',
      title: 'Pizza place',
      entities: { phones: ['+1 555 0100'], hours: ['Mon–Fri 9–5'] },
    });
    render(<CardDetails item={item} categories={[]} />);
    expect(screen.getByRole('region', { name: 'Details' })).toBeInTheDocument();
    const details = screen.getByRole('list', { name: 'Extracted details' });
    expect(within(details).getByText('Phone')).toBeInTheDocument();
    expect(within(details).getByText(/\+1 555 0100/)).toBeInTheDocument();
    expect(within(details).getByText('Hours')).toBeInTheDocument();
  });

  it('shows the category names and the type', () => {
    const item = makeItem({ type: 'link', categoryIds: ['c-school', 'c-food', 'c-hidden'] });
    render(<CardDetails item={item} categories={[food, school]} />);
    expect(screen.getByText('Categories').nextElementSibling).toHaveTextContent('School, Food');
    expect(screen.getByText('Link')).toBeInTheDocument();
  });

  it('makes each category a "Browse <name>" button when it can browse it (D336)', () => {
    const onCategory = vi.fn();
    const item = makeItem({ categoryIds: ['c-school', 'c-food'] });
    render(<CardDetails item={item} categories={[food, school]} onCategory={onCategory} />);
    fireEvent.click(screen.getByRole('button', { name: 'Browse Food' }));
    expect(onCategory).toHaveBeenCalledWith('food');
    expect(screen.getByRole('button', { name: 'Browse School' })).toBeInTheDocument();
    expect(screen.queryByText('School, Food')).not.toBeInTheDocument();
  });

  it('explains when nothing was extracted', () => {
    render(<CardDetails item={makeItem({ entities: { phones: [] } })} categories={[]} />);
    expect(screen.getByText(NO_DETAILS_COPY)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Extracted details' })).not.toBeInTheDocument();
    expect(screen.getByText('None')).toBeInTheDocument();
  });
});
