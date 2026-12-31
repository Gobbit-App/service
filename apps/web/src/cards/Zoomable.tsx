import { useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useFrameLanguage } from '../i18n/reader-frame';
import { IconButton } from '../ui/buttons/IconButton';
import { CARD_COPY } from './card-copy';

const ZOOMS = [1, 1.5, 2, 3] as const;

/**
 * A picture with zoom out, reset and zoom in for mouse users (CSS hides them on touch, where
 * pinch works). The picture is scaled inside its own box, so the card keeps its height.
 */
export function Zoomable({ children }: { children: (zoom: number) => ReactNode }): ReactElement {
  const copy = CARD_COPY[useFrameLanguage()];
  const view = useRef<HTMLDivElement>(null);
  const previous = useRef(1);
  const [step, setStep] = useState(0);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const zoom = ZOOMS[step] ?? 1;
  const zoomed = step > 0;
  const atStart = zoomed ? null : copy.atFullWidth;

  // Scrollbars take room: without the size from before, the picture and the card would shift.
  const zoomIn = () => {
    const el = view.current;
    if (!zoomed && el) setBox({ width: el.offsetWidth, height: el.offsetHeight });
    setStep((s) => Math.min(ZOOMS.length - 1, s + 1));
  };

  // Keep the middle of what is on screen in the middle.
  useLayoutEffect(() => {
    const el = view.current;
    const k = zoom / previous.current;
    previous.current = zoom;
    if (!el || k === 1) return;
    el.scrollLeft = (el.scrollLeft + el.clientWidth / 2) * k - el.clientWidth / 2;
    el.scrollTop = (el.scrollTop + el.clientHeight / 2) * k - el.clientHeight / 2;
  }, [zoom]);

  return (
    <div className="zoomable">
      <div
        ref={view}
        className={`zoomable__view${zoomed ? ' zoomable__view--zoomed' : ''}`}
        // Scaling grows to the right, which an RTL scroller could never reach.
        dir="ltr"
        style={zoomed && box.height ? { height: box.height } : undefined}
        tabIndex={zoomed ? 0 : undefined}
        role={zoomed ? 'group' : undefined}
        aria-label={zoomed ? copy.zoomedPicture : undefined}
      >
        <div
          className="zoomable__stage"
          style={
            zoomed ? { transform: `scale(${zoom})`, width: box.width || undefined } : undefined
          }
        >
          {children(zoom)}
        </div>
      </div>
      <div className="zoomable__tools">
        <IconButton
          icon="zoom-out"
          label={copy.zoomOut}
          disabledReason={atStart}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
        />
        <IconButton
          icon="undo"
          label={copy.zoomReset}
          disabledReason={atStart}
          onClick={() => setStep(0)}
        />
        <IconButton
          icon="zoom-in"
          label={copy.zoomIn}
          disabledReason={step === ZOOMS.length - 1 ? copy.atClosestZoom : null}
          onClick={zoomIn}
        />
      </div>
    </div>
  );
}
