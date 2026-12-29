import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NavigateContext } from './NavLink';
import { MoreMenu, type MenuAction } from './MoreMenu';

function setup(extra: Partial<MenuAction> = {}) {
  const archive = vi.fn();
  const remove = vi.fn();
  const navigate = vi.fn();
  const actions: MenuAction[] = [
    { key: 'history', label: 'History', icon: 'history', href: '/d/x/log?item=1' },
    { key: 'archive', label: 'Archive', icon: 'archive', onSelect: archive, ...extra },
    { key: 'delete', label: 'Delete', icon: 'trash', onSelect: remove, tone: 'danger' },
  ];
  render(
    <NavigateContext.Provider value={navigate}>
      <button type="button">outside</button>
      <MoreMenu actions={actions} />
    </NavigateContext.Provider>,
  );
  return { archive, remove, navigate };
}

describe('MoreMenu (D213)', () => {
  it('opens a menu and focuses the first item', async () => {
    setup();
    const trigger = screen.getByRole('button', { name: 'More actions' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitem', { name: 'History' })).toHaveFocus();
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveClass('menu__item--danger');
  });

  it('moves with arrows, Home and End, and closes with Escape', async () => {
    setup();
    const trigger = screen.getByRole('button', { name: 'More actions' });
    trigger.focus();
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Archive' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('menuitem', { name: 'History' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('runs an action or navigates, then closes', async () => {
    const { archive, navigate } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    expect(archive).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'History' }));
    expect(navigate).toHaveBeenCalledWith('/d/x/log?item=1');
  });

  it('ignores an item with a disabled reason', async () => {
    const { archive } = setup({ disabledReason: 'needs a connection' });
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const item = screen.getByRole('menuitem', { name: 'Archive' });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(item);
    expect(archive).not.toHaveBeenCalled();
  });

  it('closes on a pointer outside', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(screen.getByRole('button', { name: 'outside' }));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('shows a detail line as the item description, not its name', async () => {
    setup({ detail: 'me@example.com' });
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const item = screen.getByRole('menuitem', { name: 'Archive' });
    expect(item).toHaveAccessibleDescription('me@example.com');
  });
});

describe('MoreMenu choices (D381)', () => {
  const choices: MenuAction[] = [
    { key: 'a', label: 'Family', href: '/d/family', checked: true },
    { key: 'b', label: 'Niran', href: '/d/me', checked: false },
    { key: 'all', label: 'All decks', icon: 'list', href: '/?all=true' },
  ];

  it('renders checked items as menuitemradio with a check mark slot', async () => {
    render(<MoreMenu label="Switch deck" actions={choices} />);
    await userEvent.click(screen.getByRole('button', { name: 'Switch deck' }));
    const current = screen.getByRole('menuitemradio', { name: 'Family' });
    expect(current).toHaveAttribute('aria-checked', 'true');
    expect(current.querySelector('.menu__check svg')).not.toBeNull();
    const other = screen.getByRole('menuitemradio', { name: 'Niran' });
    expect(other).toHaveAttribute('aria-checked', 'false');
    expect(other.querySelector('.menu__check svg')).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'All decks' })).toBeInTheDocument();
  });

  it('moves focus across radio and plain items alike', async () => {
    render(<MoreMenu label="Switch deck" actions={choices} />);
    await userEvent.click(screen.getByRole('button', { name: 'Switch deck' }));
    expect(screen.getByRole('menuitemradio', { name: 'Family' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'All decks' })).toHaveFocus();
  });

  it('aligns to the trigger start with align="start"', async () => {
    render(<MoreMenu label="Switch deck" actions={choices} align="start" />);
    const trigger = screen.getByRole('button', { name: 'Switch deck' });
    trigger.getBoundingClientRect = () =>
      ({ left: 40, right: 84, top: 0, bottom: 44, width: 44, height: 44 }) as DOMRect;
    await userEvent.click(trigger);
    expect(screen.getByRole('menu').style.left).toBe('40px');
  });
});

describe('MoreMenu groups', () => {
  const grouped: MenuAction[] = [
    { key: 'all', label: 'All', href: '/d/x', checked: false },
    { key: 'c', label: 'Music', href: '/d/x/c/music', checked: false, group: 'scroll' },
    { key: 'f', label: 'Favorites', href: '/f', checked: true, group: 'system', icon: 'star' },
  ];
  const open = async (actions: readonly MenuAction[] = grouped) => {
    render(<MoreMenu label="View" actions={actions} />);
    await userEvent.click(screen.getByRole('button', { name: 'View' }));
  };

  it('puts system rows after a divider, outside the scroll area, keeping their icon', async () => {
    await open();
    expect(screen.getByRole('separator')).toBeInTheDocument();
    const favorites = screen.getByRole('menuitemradio', { name: 'Favorites' });
    expect(favorites.closest('.menu__scroll')).toBeNull();
    expect(favorites.querySelector('.menu__check--system svg')).not.toBeNull();
    expect(screen.getByRole('menuitemradio', { name: 'Music' }).closest('.menu__scroll')).not.toBe(
      null,
    );
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(favorites).toHaveFocus();
  });

  it('stays open while it scrolls, and closes when the page does', async () => {
    await open();
    fireEvent.scroll(document.querySelector('.menu__scroll')!);
    fireEvent.scroll(screen.getByRole('menu'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.scroll(document);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('adds no divider or scroll area to a plain menu', async () => {
    await open([{ key: 'a', label: 'Archive', icon: 'archive' }]);
    expect(screen.queryByRole('separator')).toBeNull();
    expect(document.querySelector('.menu__scroll')).toBeNull();
  });
});

describe('MoreMenu long press (D275)', () => {
  it('runs onLongPress instead of opening the menu', () => {
    vi.useFakeTimers();
    try {
      const onLongPress = vi.fn();
      render(
        <MoreMenu
          label="Add"
          actions={[{ key: 'new', label: 'New card', icon: 'plus', onSelect: vi.fn() }]}
          onLongPress={onLongPress}
        />,
      );
      const trigger = screen.getByRole('button', { name: 'Add' });
      fireEvent.pointerDown(trigger, { button: 0, clientX: 5, clientY: 5 });
      act(() => vi.advanceTimersByTime(500));
      fireEvent.pointerUp(trigger);
      fireEvent.click(trigger);
      expect(onLongPress).toHaveBeenCalledOnce();
      expect(screen.queryByRole('menu')).toBeNull();
      fireEvent.click(trigger);
      expect(screen.getByRole('menu')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
