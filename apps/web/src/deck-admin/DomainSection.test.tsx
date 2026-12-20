import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeDeck } from '../test/fixtures';
import { DomainSection } from './DomainSection';

const domain = { hostname: 'grandma.example.org', status: 'pending' as const };

describe('DomainSection (062 US1)', () => {
  it('shows hostname and status to an owner', () => {
    render(<DomainSection deck={makeDeck({ role: 'owner', domain })} />);
    expect(screen.getByText('grandma.example.org')).toBeInTheDocument();
    expect(screen.getByText('Being set up')).toBeInTheDocument();
  });

  it('renders nothing without a domain or for a non-owner', () => {
    const none = render(<DomainSection deck={makeDeck({ role: 'owner', domain: null })} />);
    expect(none.container).toBeEmptyDOMElement();
    const reader = render(<DomainSection deck={makeDeck({ role: 'reader', domain })} />);
    expect(reader.container).toBeEmptyDOMElement();
  });
});
