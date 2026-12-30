import { fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEndPull } from './use-end-pull';

function setup(direction: 'ltr' | 'rtl', ends: { hasPrev: boolean; hasNext: boolean }) {
  const track = document.createElement('div');
  track.style.direction = direction;
  document.body.append(track);
  const onEnd = vi.fn();
  const ref = { current: track };
  renderHook(() => useEndPull(ref, { ...ends, onEnd }));
  const pull = (dx: number) => {
    fireEvent.touchStart(track, { touches: [{ clientX: 200, clientY: 300 }] });
    fireEvent.touchEnd(track, { changedTouches: [{ clientX: 200 + dx, clientY: 300 }] });
  };
  return { track, onEnd, pull };
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('useEndPull direction (D593)', () => {
  it('rtl: a right swipe asks for next', () => {
    const { onEnd, pull } = setup('rtl', { hasPrev: true, hasNext: false });
    pull(80);
    expect(onEnd.mock.calls).toEqual([['next']]);
  });

  it('rtl: a left swipe asks for previous', () => {
    const { onEnd, pull } = setup('rtl', { hasPrev: false, hasNext: true });
    pull(-80);
    expect(onEnd.mock.calls).toEqual([['prev']]);
  });

  it('ltr: a left swipe asks for next', () => {
    const { onEnd, pull } = setup('ltr', { hasPrev: true, hasNext: false });
    pull(-80);
    expect(onEnd.mock.calls).toEqual([['next']]);
  });

  it('reads the track direction once', () => {
    const style = vi.spyOn(window, 'getComputedStyle');
    const { track, pull } = setup('rtl', { hasPrev: false, hasNext: false });
    pull(80);
    pull(-80);
    expect(style.mock.calls.filter(([element]) => element === track)).toHaveLength(1);
  });
});
