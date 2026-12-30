import type { ButtonHTMLAttributes, ReactElement, Ref } from 'react';
import { Icon, type IconName } from '../icons/Icon';
import { classNames, guardClick, tipText } from './button-props';

export type ButtonVariant = 'primary' | 'ghost' | 'danger' | 'link';

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'button',
  ghost: 'button button--ghost',
  danger: 'button button--danger',
  link: 'button button--link',
};

/** No `dir`: the row follows the frame and only the label takes its own direction (061).
 *  `aria-label` is allowed for a name that says more than the visible label (e.g. "Revoke Phone"). */
export interface ButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'aria-pressed' | 'dir'
> {
  icon: IconName;
  /** Visible label (hidden below 480 px) and the accessible name unless `aria-label` is given. */
  label: string;
  variant?: ButtonVariant;
  disabledReason?: string | null;
  /** Toggle state; a fillable icon is drawn filled while pressed. */
  pressed?: boolean;
  /** Shown after the label, and part of the name, when above zero. */
  count?: number;
  /** Called instead of `onClick` while `disabledReason` is set (D308). */
  onBlockedClick?: () => void;
  ref?: Ref<HTMLButtonElement>;
}

/** D211: an icon + label button; the label collapses to icon-only on narrow screens (FR-005). */
export function Button({
  icon,
  label,
  variant = 'primary',
  disabledReason,
  onBlockedClick,
  pressed,
  count = 0,
  className,
  onClick,
  type = 'button',
  ...rest
}: ButtonProps): ReactElement {
  return (
    <button
      {...rest}
      type={type}
      className={classNames(VARIANT_CLASS[variant], 'button--icon', className)}
      aria-pressed={pressed}
      aria-disabled={disabledReason ? true : undefined}
      data-tip={tipText(label, undefined, disabledReason)}
      onClick={guardClick(disabledReason, onClick, onBlockedClick)}
    >
      <Icon name={icon} filled={pressed} />
      <span className="button__label" dir="auto">
        {label}
      </span>
      {count > 0 && (
        <>
          {' '}
          <span className="button__count">{count}</span>
        </>
      )}
    </button>
  );
}
