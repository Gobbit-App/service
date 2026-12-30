import { hostHref } from '../app/host';
import {
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Avatar, type AvatarMember } from './Avatar';
import { classNames, tipText } from './buttons/button-props';
import { Icon, type IconName } from './icons/Icon';
import { isPlainClick, useNavigateHref } from './NavLink';
import { useLongPress } from './use-long-press';
import { frameOf } from '@gobbit/shared/i18n';
import { useFrameLanguage } from '../i18n/reader-frame';
import { UI_COPY } from './ui-copy';

export interface MenuAction {
  key: string;
  label: string;
  /** Required for plain actions; a `checked` choice draws a check mark instead. */
  icon?: IconName;
  /** Draws this member's avatar in the icon slot (the Profile item). */
  avatar?: AvatarMember;
  /** 043 (D381): a choice among the menu's options (`menuitemradio`); true = the current one. */
  checked?: boolean;
  /** Run on select; or `href` to navigate in-app. */
  onSelect?: () => void;
  href?: string;
  tone?: 'danger' | 'accent';
  /**
   * `scroll` rows share one area that scrolls on its own; `system` rows follow a divider and keep
   * their icon even when checked. Order is: ungrouped, `scroll`, `system`.
   */
  group?: 'scroll' | 'system';
  /** Shown in the item's tooltip; the item stays focusable but does nothing. */
  disabledReason?: string | null;
  /** D276: a muted second line (e.g. the signed-in email under "Sign out"). */
  detail?: string;
}

const ITEM = '[role="menuitem"], [role="menuitemradio"]';
const GAP_PX = 4;

export type MenuAlign = 'start' | 'end';

/**
 * The menu is portalled to <body> with fixed coordinates so cards (overflow: hidden) and
 * browse panes (transforms) never clip it. It opens below the trigger, or above when the
 * viewport has no room, aligned to the trigger's inline end (or start, D381).
 */
function menuPosition(
  trigger: HTMLElement,
  menu: HTMLElement,
  align: MenuAlign,
): { top: number; left: number } {
  const rect = trigger.getBoundingClientRect();
  const height = menu.offsetHeight;
  const width = menu.offsetWidth;
  const below = rect.bottom + GAP_PX + height <= window.innerHeight || rect.top < height;
  const rtl = getComputedStyle(trigger).direction === 'rtl';
  const atStart = align === 'start';
  const left = rtl === atStart ? rect.right - width : rect.left;
  return {
    top: below ? rect.bottom + GAP_PX : rect.top - GAP_PX - height,
    left: Math.max(GAP_PX, Math.min(left, window.innerWidth - width - GAP_PX)),
  };
}

function focusItem(menu: HTMLElement | null, index: number): void {
  const items = menu?.querySelectorAll<HTMLElement>(ITEM);
  if (!items || items.length === 0) return;
  items[(index + items.length) % items.length]?.focus();
}

/**
 * D213: a menu button (WAI-ARIA APG) for the actions that don't fit a card's bar. Arrow keys,
 * Home/End move; Escape closes and returns focus; a pointer outside closes.
 */
export function MoreMenu({
  actions,
  label: labelProp,
  icon = 'more',
  trigger,
  className,
  triggerClassName,
  disabled = false,
  onLongPress,
  align = 'end',
}: {
  actions: readonly MenuAction[];
  /** Accessible name of the menu button. */
  label?: string;
  icon?: IconName;
  /** Visible content of the trigger instead of the icon (e.g. "3 / 12"). */
  trigger?: ReactNode;
  className?: string;
  /** Extra class on the trigger button. */
  triggerClassName?: string;
  disabled?: boolean;
  /** D275: press and hold runs this instead of opening the menu. */
  onLongPress?: () => void;
  /** Which trigger edge the menu lines up with; `start` for menus that open from a title. */
  align?: MenuAlign;
}): ReactElement {
  const frame = useFrameLanguage();
  const label = labelProp ?? UI_COPY[frame].moreActions;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const navigate = useNavigateHref();
  const longPress = useLongPress(disabled ? undefined : onLongPress);

  // Before paint: place the menu, then focus its first item.
  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return;
    const { top, left } = menuPosition(button.current, menu.current, align);
    menu.current.style.top = `${top}px`;
    menu.current.style.left = `${left}px`;
    focusItem(menu.current, 0);
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !menu.current?.contains(target)) setOpen(false);
    };
    const onViewportChange = (event: Event) => {
      // The menu's own scrolling (wheel, touch, arrow focus) is not the viewport moving.
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const items = Array.from(menu.current?.querySelectorAll<HTMLElement>(ITEM) ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const moves: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: items.length - 1,
    };
    if (event.key in moves) {
      event.preventDefault();
      event.stopPropagation();
      focusItem(menu.current, moves[event.key] ?? 0);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') {
      close(false);
    }
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' && !open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(true);
    }
  };

  const select = (action: MenuAction) => {
    if (action.disabledReason) return;
    close(true);
    if (!action.href) return action.onSelect?.();
    const target = hostHref(action.href);
    // An account page seen from a deck host lives on the main site: a full load.
    if (target.document) window.location.assign(target.href);
    else navigate(target.href);
  };

  const renderItem = (action: MenuAction) => {
    const itemClass = classNames(
      'menu__item',
      action.tone === 'danger' && 'menu__item--danger',
      action.tone === 'accent' && 'menu__item--accent',
    );
    const content = (
      <>
        {action.group === 'system' && action.icon ? (
          <span className="menu__check menu__check--system" aria-hidden="true">
            <Icon name={action.icon} />
          </span>
        ) : action.checked === undefined ? (
          action.avatar ? (
            <Avatar member={action.avatar} decorative />
          ) : (
            action.icon && <Icon name={action.icon} />
          )
        ) : (
          <span className="menu__check" aria-hidden="true">
            {action.checked && <Icon name="check" />}
          </span>
        )}
        {action.detail ? (
          <span className="menu__text">
            <span>{action.label}</span>
            <span id={`${menuId}-${action.key}-detail`} className="menu__detail" dir="auto">
              {action.detail}
            </span>
          </span>
        ) : (
          <span>{action.label}</span>
        )}
      </>
    );
    const common = {
      role: action.checked === undefined ? 'menuitem' : 'menuitemradio',
      'aria-checked': action.checked,
      tabIndex: -1,
      className: itemClass,
      'aria-disabled': action.disabledReason ? true : undefined,
      // The detail describes the item; the label alone names it.
      'aria-label': action.detail ? action.label : undefined,
      'aria-describedby': action.detail ? `${menuId}-${action.key}-detail` : undefined,
      'data-tip': action.disabledReason
        ? tipText(action.label, undefined, action.disabledReason)
        : undefined,
    } as const;
    return (
      <li key={action.key} role="none">
        {action.href ? (
          <a
            {...common}
            href={hostHref(action.href).href}
            onClick={(event) => {
              if (!isPlainClick(event)) return;
              event.preventDefault();
              select(action);
            }}
          >
            {content}
          </a>
        ) : (
          <button {...common} type="button" onClick={() => select(action)}>
            {content}
          </button>
        )}
      </li>
    );
  };
  const scrolling = actions.filter((a) => a.group === 'scroll');
  const system = actions.filter((a) => a.group === 'system');

  return (
    <div className={classNames('menu-button', className)} ref={root}>
      <button
        ref={button}
        type="button"
        className={classNames(trigger ? 'menu-button__trigger' : 'icon-button', triggerClassName)}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-tip={open ? undefined : label}
        disabled={disabled}
        {...longPress.bind}
        onClick={() => {
          if (!longPress.consumeClick()) setOpen((was) => !was);
        }}
        onKeyDown={onTriggerKeyDown}
      >
        {trigger ?? <Icon name={icon} />}
      </button>
      {open &&
        createPortal(
          <ul
            ref={menu}
            id={menuId}
            className={classNames('menu', system.length > 0 && 'menu--sectioned')}
            role="menu"
            aria-label={label}
            // Outside `.app`, so it cannot inherit the frame.
            {...frameOf(frame)}
            onKeyDown={onMenuKeyDown}
          >
            {actions.filter((a) => !a.group).map(renderItem)}
            {scrolling.length > 0 && (
              <li role="none" className="menu__scroll">
                <ul role="group">{scrolling.map(renderItem)}</ul>
              </li>
            )}
            {system.length > 0 && <li role="separator" className="menu__separator" />}
            {system.map(renderItem)}
          </ul>,
          document.body,
        )}
    </div>
  );
}
