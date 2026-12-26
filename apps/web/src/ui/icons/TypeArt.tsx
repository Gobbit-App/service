import type { ReactElement, ReactNode } from 'react';
import type { ItemType } from '@gobbit/shared';

/** The duotone drawings of the card-type tiles. Decorative only: controls use `Icon` (D210). */
const ART: Record<ItemType, ReactNode> = {
  text: (
    <>
      <rect
        x="4"
        y="9"
        width="15"
        height="12"
        rx="3.5"
        transform="rotate(-7 4 9)"
        fill="currentColor"
        fillOpacity="0.22"
      />
      <path d="M8.5 13.5C10.5 12.2 13 12.4 15 13.6M8.5 17C10.2 16.3 12 16.5 13.5 17.2" />
      <path
        d="M21.5 4.5L22.4 7.1L25 8L22.4 8.9L21.5 11.5L20.6 8.9L18 8L20.6 7.1Z"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
  reminder: (
    <>
      <circle cx="14" cy="14" r="7.5" strokeDasharray="18 6" />
      <ellipse
        cx="14"
        cy="14"
        rx="11"
        ry="4.5"
        transform="rotate(-24 14 14)"
        strokeOpacity="0.55"
      />
      <circle cx="14" cy="14" r="3.2" fill="currentColor" stroke="none" />
      <circle cx="22.5" cy="8.5" r="2.1" fill="currentColor" stroke="none" />
    </>
  ),
  event: (
    <>
      <path
        d="M4.5 9.5C4.5 8.12 5.62 7 7 7H21C22.38 7 23.5 8.12 23.5 9.5V11.8C22.2 11.8 21.2 12.8 21.2 14S22.2 16.2 23.5 16.2V18.5C23.5 19.88 22.38 21 21 21H7C5.62 21 4.5 19.88 4.5 18.5V16.2C5.8 16.2 6.8 15.2 6.8 14S5.8 11.8 4.5 11.8Z"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <path d="M10.5 7.5V20.5" strokeDasharray="2.5 2.5" />
      <path d="M16.5 9.8V10.6M16.5 17.4V18.2M12.7 14H13.5M19.5 14H20.3" />
      <circle cx="16.5" cy="14" r="2.5" fill="currentColor" stroke="none" />
    </>
  ),
  survey: (
    <>
      <rect x="4" y="5.5" width="20" height="5" rx="2.5" fill="currentColor" fillOpacity="0.22" />
      <rect x="4" y="13" width="14" height="5" rx="2.5" fill="currentColor" stroke="none" />
      <rect
        x="4"
        y="20.5"
        width="9"
        height="4"
        rx="2"
        fill="currentColor"
        fillOpacity="0.4"
        stroke="none"
      />
      <path d="M19 19.5L21.5 22L25.5 17" />
    </>
  ),
  link: (
    <>
      <rect
        x="3.5"
        y="13.5"
        width="11"
        height="9.5"
        rx="2.5"
        fill="currentColor"
        fillOpacity="0.22"
      />
      <rect
        x="14.5"
        y="4.5"
        width="10"
        height="8.5"
        rx="2.5"
        fill="currentColor"
        fillOpacity="0.35"
      />
      <path d="M9 13.5C9 9.2 11.4 7.5 14.5 7.5" />
      <path d="M19.5 13C19.5 17 17.5 18.5 14.5 18.5" strokeDasharray="2.5 2.5" />
      <circle cx="9" cy="18" r="1.75" fill="currentColor" stroke="none" />
    </>
  ),
  media: (
    <>
      <rect
        x="4"
        y="8"
        width="14"
        height="16"
        rx="3"
        transform="rotate(-10 4 8)"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <rect x="9.5" y="5.5" width="14" height="16" rx="3" fill="currentColor" fillOpacity="0.28" />
      <path d="M13 14.5V12.5M16.5 16V11M20 14.5V12.5" />
    </>
  ),
  table: (
    <>
      <g fill="currentColor" stroke="none">
        <rect x="4" y="6" width="9" height="4.5" rx="2" />
        <rect x="15" y="6" width="9" height="4.5" rx="2" fillOpacity="0.35" />
        <circle cx="21.5" cy="14.5" r="2" />
        <rect x="13" y="18.5" width="11" height="4" rx="2" fillOpacity="0.55" />
      </g>
      <rect x="4" y="12.5" width="13" height="4" rx="2" fill="currentColor" fillOpacity="0.22" />
      <rect x="4" y="18.5" width="7" height="4" rx="2" fill="currentColor" fillOpacity="0.22" />
    </>
  ),
  calc: (
    <>
      <path d="M4.5 9H23.5M4.5 15.5H23.5" strokeOpacity="0.45" />
      <rect x="6" y="20" width="16" height="4" rx="2" fill="currentColor" fillOpacity="0.25" />
      <g fill="currentColor" stroke="none">
        <circle cx="10.5" cy="9" r="2.75" />
        <circle cx="18" cy="15.5" r="2.75" />
        <circle cx="19" cy="22" r="1.2" />
      </g>
    </>
  ),
};

export function TypeArt({ type }: { type: ItemType }): ReactElement {
  return (
    <svg
      viewBox="0 0 28 28"
      width="28"
      height="28"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ART[type]}
    </svg>
  );
}
