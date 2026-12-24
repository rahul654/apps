// @vitest-environment jsdom
/** HoldButton (motion kit): acts only after being held for `holdMs`; a quick click shows the hint. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HoldButton } from './motion';

let host: HTMLDivElement;
let root: Root;

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

function render(onConfirm: () => void, holdMs?: number) {
  act(() => {
    root.render(
      <HoldButton onConfirm={onConfirm} holdMs={holdMs} hint="Hold to delete">
        Delete
      </HoldButton>,
    );
  });
  return host.querySelector('button')!;
}

const pointer = (el: Element, type: 'pointerdown' | 'pointerup') =>
  act(() => {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1 }));
  });

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe('HoldButton', () => {
  it('confirms once after being held for holdMs', () => {
    const onConfirm = vi.fn();
    const btn = render(onConfirm, 900);
    pointer(btn, 'pointerdown');
    expect(btn.hasAttribute('data-holding')).toBe(true);
    advance(899);
    expect(onConfirm).not.toHaveBeenCalled();
    advance(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    pointer(btn, 'pointerup');
    advance(2000);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('does nothing when released early', () => {
    const onConfirm = vi.fn();
    const btn = render(onConfirm, 1500);
    pointer(btn, 'pointerdown');
    advance(1000);
    pointer(btn, 'pointerup');
    expect(btn.hasAttribute('data-holding')).toBe(false);
    advance(2000);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('shows the hint on a quick click instead of acting', () => {
    const onConfirm = vi.fn();
    const btn = render(onConfirm);
    pointer(btn, 'pointerdown');
    advance(100);
    pointer(btn, 'pointerup');
    expect(onConfirm).not.toHaveBeenCalled();
    expect(btn.hasAttribute('data-hint')).toBe(true);
    expect(btn.querySelector('[role="status"]')?.textContent).toBe('Hold to delete');
    advance(1500);
    expect(btn.hasAttribute('data-hint')).toBe(false);
  });

  it('works with Enter held on the keyboard', () => {
    const onConfirm = vi.fn();
    const btn = render(onConfirm, 900);
    act(() => {
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    advance(900);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
