import { useLayoutEffect, useRef, type HTMLAttributes, type ReactElement } from 'react';
import { classNames } from './button-props';

/** Equal columns need every button to be as wide as the widest one. */
export function equalRowFits(widths: readonly number[], gap: number, available: number): boolean {
  const needed = Math.max(0, ...widths) * widths.length + gap * (widths.length - 1);
  return needed <= available + 1;
}

/**
 * The one way to put buttons side by side: equal widths, one line. When that doesn't fit it turns
 * into one column of equal buttons (icons only in a toolbar or card bar); it never wraps.
 * Only buttons go inside.
 */
export function ButtonRow({ className, ...rest }: HTMLAttributes<HTMLDivElement>): ReactElement {
  const ref = useRef<HTMLDivElement>(null);

  // Every render: a new label or language changes the buttons without resizing the row.
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const buttons = [...row.children];
    const fit = () => {
      // Always measured untightened, or a tight row would "fit" and flap.
      row.classList.remove('button-row--tight');
      const widths = buttons.map((button) => button.getBoundingClientRect().width);
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      row.classList.toggle('button-row--tight', !equalRowFits(widths, gap, row.clientWidth));
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    // The parent, because the row hugs its buttons; the buttons, because fonts load late.
    for (const element of [row.parentElement, ...buttons]) if (element) observer.observe(element);
    return () => observer.disconnect();
  });

  return <div {...rest} ref={ref} className={classNames('button-row', className)} />;
}
