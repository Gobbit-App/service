import type { ReactElement, ReactNode } from 'react';
import { hostHref } from '../../app/host';
import { Icon, type IconName } from '../icons/Icon';
import { isPlainClick, useNavigateHref } from '../NavLink';
import { classNames, tipText } from './button-props';

/**
 * D211: an in-app link drawn as an icon (a real anchor: new tab and copy link keep working).
 * `children` (e.g. a count badge) render after the icon.
 */
export function IconLink({
  href,
  icon,
  label,
  tip,
  className,
  children,
}: {
  href: string;
  icon: IconName;
  label: string;
  tip?: string;
  className?: string;
  children?: ReactNode;
}): ReactElement {
  const navigate = useNavigateHref();
  const target = hostHref(href);
  return (
    <a
      href={target.href}
      className={classNames('icon-button', className)}
      aria-label={label}
      data-tip={tipText(label, tip)}
      onClick={(event) => {
        if (target.document || !isPlainClick(event)) return;
        event.preventDefault();
        navigate(target.href);
      }}
    >
      <Icon name={icon} />
      {children}
    </a>
  );
}
