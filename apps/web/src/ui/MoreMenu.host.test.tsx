import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setDeckHost } from '../app/host';
import { MoreMenu } from './MoreMenu';
import { NavigateContext } from './NavLink';

describe('MoreMenu on a deck host (D605)', () => {
  afterEach(() => setDeckHost(null));

  it('links account pages to the main site and keeps deck pages in the app', async () => {
    setDeckHost({
      deckId: 'd1',
      slug: 'family',
      name: 'Family',
      language: 'en',
      mainUrl: 'https://main.example',
    });
    const navigate = vi.fn();
    render(
      <NavigateContext.Provider value={navigate}>
        <MoreMenu
          label="Menu"
          icon="more"
          actions={[
            { key: 'settings', label: 'Settings', icon: 'settings', href: '/settings' },
            { key: 'deck', label: 'Deck settings', icon: 'list', href: '/d/family/settings' },
          ]}
        />
      </NavigateContext.Provider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toHaveAttribute(
      'href',
      'https://main.example/settings',
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Deck settings' }));
    expect(navigate).toHaveBeenCalledWith('/settings');
  });
});
