import type { ReactElement } from 'react';
import { encode } from 'uqr';

/** D731: drawn here, so the key is not sent twice. Dark on white in both themes, or it won't scan. */
export function QrCode({ value, label }: { value: string; label: string }): ReactElement {
  const { size, data } = encode(value, { border: 4 });
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return (
    <svg
      className="second-step__qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}
