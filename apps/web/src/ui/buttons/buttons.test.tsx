import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NavigateContext } from '../NavLink';
import { Button } from './Button';
import { ButtonLink } from './ButtonLink';
import { IconButton } from './IconButton';
import { IconLink } from './IconLink';

describe('IconButton (D211)', () => {
  it('is named by its label, shows a tooltip and an icon', () => {
    render(<IconButton icon="edit" label="Edit" />);
    const button = screen.getByRole('button', { name: 'Edit' });
    expect(button).toHaveAttribute('data-tip', 'Edit');
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button).not.toHaveAttribute('aria-pressed');
  });

  it('exposes the pressed state of a toggle', () => {
    render(<IconButton icon="star" label="Remove from favorites" pressed />);
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  });

  it('stays focusable but ignores clicks while it has a disabled reason', async () => {
    const onClick = vi.fn();
    render(
      <IconButton
        icon="archive"
        label="Archive"
        disabledReason="needs a connection"
        onClick={onClick}
      />,
    );
    const button = screen.getByRole('button', { name: 'Archive' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('data-tip', 'Archive — needs a connection');
    expect(button).not.toBeDisabled();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('marks the danger tone', () => {
    render(<IconButton icon="trash" label="Delete" tone="danger" />);
    expect(screen.getByRole('button')).toHaveClass('icon-button--danger');
  });
});

describe('Button (D211)', () => {
  it('renders an icon and a label that names it', async () => {
    const onClick = vi.fn();
    render(<Button icon="check" label="Save card" onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Save card' });
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button.querySelector('.button__label')).toHaveTextContent('Save card');
    expect(button.querySelector('.button__label')).toHaveAttribute('dir', 'auto');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('while blocked, a click (even of a submit) does nothing but tell onBlockedClick', async () => {
    const onClick = vi.fn();
    const onBlockedClick = vi.fn();
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    render(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <Button
          type="submit"
          icon="check"
          label="Save"
          disabledReason="Fix 1 field"
          onClick={onClick}
          onBlockedClick={onBlockedClick}
        />
      </form>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onBlockedClick).toHaveBeenCalledOnce();
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('exposes pressed, fills the icon and keeps its name (D665)', () => {
    const { rerender } = render(<Button icon="star" label="Like" pressed={false} />);
    const button = screen.getByRole('button', { name: 'Like' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button.querySelector('svg')).toHaveAttribute('fill', 'none');
    rerender(<Button icon="star" label="Like" pressed />);
    expect(screen.getByRole('button', { name: 'Like' })).toHaveAttribute('aria-pressed', 'true');
    expect(button.querySelector('svg')).toHaveAttribute('fill', 'currentColor');
  });

  it('shows a count after the label only above zero (D665)', () => {
    const { rerender } = render(<Button icon="star" label="Like" count={3} />);
    const button = screen.getByRole('button', { name: 'Like 3' });
    // Apart from the label, so a tight row can hide the word and keep the number.
    expect(button.querySelector('.button__label')).toHaveTextContent(/^Like$/);
    expect(button).not.toHaveAttribute('aria-pressed');
    rerender(<Button icon="star" label="Like" count={0} />);
    expect(button).toHaveAccessibleName('Like');
    expect(button).not.toHaveTextContent('0');
  });

  it('uses the danger style', () => {
    render(<Button icon="trash" label="Revoke" variant="danger" />);
    expect(screen.getByRole('button')).toHaveClass('button--danger');
  });
});

describe('IconLink and ButtonLink', () => {
  it('navigate in-app on a plain click', async () => {
    const navigate = vi.fn();
    render(
      <NavigateContext.Provider value={navigate}>
        <IconLink href="/settings" icon="settings" label="Settings" />
        <ButtonLink href="/d/x/new" icon="plus" label="Add card" />
      </NavigateContext.Provider>,
    );
    const settings = screen.getByRole('link', { name: 'Settings' });
    expect(settings).toHaveAttribute('data-tip', 'Settings');
    await userEvent.click(settings);
    await userEvent.click(screen.getByRole('link', { name: 'Add card' }));
    expect(navigate.mock.calls.map(([href]) => href)).toEqual(['/settings', '/d/x/new']);
  });

  it('an external ButtonLink opens a new tab without in-app navigation', async () => {
    const navigate = vi.fn();
    render(
      <NavigateContext.Provider value={navigate}>
        <ButtonLink href="https://example.com" icon="external" label="Open link" external />
      </NavigateContext.Provider>,
    );
    const link = screen.getByRole('link', { name: 'Open link' });
    expect(link).toHaveAttribute('href', 'https://example.com');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveClass('button', 'button--icon');
    link.addEventListener('click', (event) => event.preventDefault());
    await userEvent.click(link);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a document ButtonLink leaves navigation to the browser (D226)', () => {
    const navigate = vi.fn();
    render(
      <NavigateContext.Provider value={navigate}>
        <ButtonLink href="/welcome" icon="send" label="Join the waitlist" document />
      </NavigateContext.Provider>,
    );
    const link = screen.getByRole('link', { name: 'Join the waitlist' });
    expect(link).toHaveAttribute('href', '/welcome');
    expect(link).toHaveClass('button', 'button--icon');
    // Seen after React's handler, then stopped so jsdom does not try to load the page.
    let preventedByApp: boolean | undefined;
    const observe = (event: Event) => {
      preventedByApp = event.defaultPrevented;
      event.preventDefault();
    };
    window.addEventListener('click', observe);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    window.removeEventListener('click', observe);
    expect(preventedByApp).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
