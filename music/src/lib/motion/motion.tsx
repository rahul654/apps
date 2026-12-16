/**
 * Motion kit: React pieces for the interactions in motion.css (see README.md). Each app keeps its
 * own copy of both files; keep the copies in step with this one. No dependencies beyond React.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type ReactNode, type RefObject } from 'react';

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

/* ------------------------------------------------------------------------------------------ */
/* 2. Hold to confirm                                                                          */
/* ------------------------------------------------------------------------------------------ */

export interface HoldButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  /** Runs once the button has been held for `holdMs`. */
  onConfirm: () => void;
  /** How long to hold; longer for bulk or irreversible actions. */
  holdMs?: number;
  /** Shown when the button is only clicked or tapped. */
  hint?: string;
  children: ReactNode;
}

/**
 * A button that acts only after being held: pointer (mouse, touch, pen) or Enter/Space. Letting go
 * early drains the fill back. A plain click shows `hint` instead of acting. Replaces
 * `window.confirm` for deletes.
 */
export function HoldButton({ onConfirm, holdMs = 900, hint = 'Hold to confirm', className, children, style, disabled, ...rest }: HoldButtonProps) {
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const started = useRef(0);
  const confirm = useRef(onConfirm);
  confirm.current = onConfirm;

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => () => {
    clear();
    if (hintTimer.current) clearTimeout(hintTimer.current);
  }, []);

  const start = () => {
    if (disabled || timer.current) return;
    setDone(false);
    setHolding(true);
    started.current = Date.now();
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      setDone(true);
      setTimeout(() => setDone(false), 400);
      confirm.current();
    }, holdMs);
  };
  const stop = () => {
    if (!timer.current) return;
    const short = Date.now() - started.current < 250;
    clear();
    setHolding(false);
    if (short) {
      setShowHint(true);
      if (hintTimer.current) clearTimeout(hintTimer.current);
      hintTimer.current = setTimeout(() => setShowHint(false), 1400);
    }
  };

  return (
    <button
      type="button"
      {...rest}
      disabled={disabled}
      className={`mo-hold${className ? ` ${className}` : ''}`}
      style={{ ...style, ['--mo-hold-ms' as string]: `${holdMs}ms` } as CSSProperties}
      data-holding={holding || undefined}
      data-done={done || undefined}
      data-hint={showHint || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        start();
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === 'Enter' || e.key === ' ') stop();
      }}
      onBlur={stop}
    >
      <span className="mo-hold-clip" aria-hidden="true">
        <span className="mo-hold-fill" />
      </span>
      {children}
      <span className="mo-hold-hint" role="status">
        {showHint ? hint : ''}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* 6. Button to progress                                                                       */
/* ------------------------------------------------------------------------------------------ */

export interface ProgressButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  busy: boolean;
  /** 0..1 while busy; null/undefined = indeterminate. */
  progress?: number | null;
  /** Accessible name of the progress while busy, e.g. "Uploading". */
  busyLabel?: string;
}

/** The button collapses into a progress bar while `busy`, then turns back into the button. */
export function ProgressButton({ busy, progress, busyLabel = 'Working', className, children, disabled, style, ...rest }: ProgressButtonProps) {
  const p = progress == null ? null : Math.max(0, Math.min(1, progress));
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`mo-pbtn${className ? ` ${className}` : ''}`}
      data-busy={busy || undefined}
      data-indeterminate={(busy && p == null) || undefined}
      style={{ ...style, ['--mo-p' as string]: p ?? 0 } as CSSProperties}
    >
      <span className="mo-pbtn-label">{children}</span>
      <span className="mo-pbtn-bar" aria-hidden="true" />
      {busy && (
        <span className="mo-sr" role="progressbar" aria-label={busyLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p == null ? undefined : Math.round(p * 100)} />
      )}
    </button>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* 4. Tab pill glide                                                                           */
/* ------------------------------------------------------------------------------------------ */

/**
 * Slides a pill behind the active item of a tab row. Put `className="mo-glide"` on the row,
 * render `<span className="mo-glide-pill" ref={pillRef} aria-hidden="true" />` as its first child,
 * and pass `key` = the active value so it re-measures. The active item is found by `selector`.
 */
export function useGlide<T extends HTMLElement>(key: unknown, selector = '[aria-selected="true"], [aria-pressed="true"], [aria-current="page"], [aria-checked="true"], .active') {
  const rowRef = useRef<T | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const last = useRef<number | null>(null);
  const place = useCallback(() => {
    const row = rowRef.current;
    const pill = pillRef.current;
    if (!row || !pill) return;
    const el = row.querySelector<HTMLElement>(selector);
    if (!el) {
      delete pill.dataset.ready;
      return;
    }
    const left = el.offsetLeft;
    const right = row.clientWidth - left - el.offsetWidth;
    pill.dataset.dir = last.current == null || left >= last.current ? 'right' : 'left';
    if (last.current == null) pill.style.transition = 'none';
    pill.style.left = `${left}px`;
    pill.style.right = `${right}px`;
    pill.style.top = `${el.offsetTop}px`;
    pill.style.height = `${el.offsetHeight}px`;
    pill.style.borderRadius = getComputedStyle(el).borderRadius;
    if (last.current == null) {
      void pill.offsetWidth;
      pill.style.transition = '';
    }
    last.current = left;
    pill.dataset.ready = '';
  }, [selector]);
  useLayoutEffect(place, [key, place]);
  useEffect(() => {
    const row = rowRef.current;
    if (!row || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => place());
    ro.observe(row);
    return () => ro.disconnect();
  }, [place]);
  return { rowRef, pillRef };
}

/* ------------------------------------------------------------------------------------------ */
/* 3. Magnetic button                                                                          */
/* ------------------------------------------------------------------------------------------ */

/**
 * The element leans toward the pointer; a child with `data-mo-label` leans further. Mouse/trackpad
 * only, and off with reduced motion. Add `className="mo-magnetic"` to the element.
 */
export function useMagnetic<T extends HTMLElement>(strength = 0.25, labelStrength = 0.45) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || !finePointer()) return;
    const label = el.querySelector<HTMLElement>('[data-mo-label]');
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      el.dataset.moActive = '';
      el.style.transform = `translate(${dx * strength}px, ${dy * strength}px)`;
      if (label) label.style.transform = `translate(${dx * (labelStrength - strength)}px, ${dy * (labelStrength - strength)}px)`;
    };
    const leave = () => {
      delete el.dataset.moActive;
      el.style.transform = '';
      if (label) label.style.transform = '';
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      leave();
    };
  }, [strength, labelStrength]);
  return ref;
}

/* ------------------------------------------------------------------------------------------ */
/* 7. Origin-aware menu                                                                        */
/* ------------------------------------------------------------------------------------------ */

/**
 * While `open`, sets the popup's transform-origin to the centre of its trigger, so the popup (with
 * `className="mo-pop"`) grows out of the button that opened it.
 */
export function useOrigin(popup: RefObject<HTMLElement | null>, trigger: RefObject<HTMLElement | null>, open: boolean) {
  useLayoutEffect(() => {
    const p = popup.current;
    const t = trigger.current;
    if (!open || !p || !t) return;
    const pr = p.getBoundingClientRect();
    const tr = t.getBoundingClientRect();
    const x = Math.max(0, Math.min(pr.width, tr.left + tr.width / 2 - pr.left));
    const y = Math.max(0, Math.min(pr.height, tr.top + tr.height / 2 - pr.top));
    p.style.transformOrigin = `${x}px ${y}px`;
  }, [popup, trigger, open]);
}

/* ------------------------------------------------------------------------------------------ */
/* 9. Velocity tilt                                                                            */
/* ------------------------------------------------------------------------------------------ */

export interface RangeBubbleProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Text in the bubble; defaults to the value. */
  format?: (v: number) => string;
  wrapClassName?: string;
}

/** A range input with a value bubble over the thumb that swings with the drag speed. */
export function RangeBubble({ format, wrapClassName, onChange, ...input }: RangeBubbleProps) {
  const wrap = useRef<HTMLSpanElement | null>(null);
  const lastV = useRef<{ v: number; t: number } | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const min = Number(input.min ?? 0);
  const max = Number(input.max ?? 100);
  const value = Number(input.value ?? input.defaultValue ?? min);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  useEffect(() => () => {
    if (settle.current) clearTimeout(settle.current);
  }, []);
  return (
    <span ref={wrap} className={`mo-range${wrapClassName ? ` ${wrapClassName}` : ''}`} style={{ ['--mo-pos' as string]: `calc(${pct}% + ${8 - pct * 0.16}px)` } as CSSProperties}>
      <input
        type="range"
        {...input}
        onPointerDown={(e) => {
          wrap.current?.setAttribute('data-dragging', '');
          input.onPointerDown?.(e);
        }}
        onPointerUp={(e) => {
          wrap.current?.removeAttribute('data-dragging');
          wrap.current?.style.setProperty('--mo-tilt', '0deg');
          input.onPointerUp?.(e);
        }}
        onChange={(e) => {
          const w = wrap.current;
          const v = Number(e.currentTarget.value);
          const t = performance.now();
          if (w && lastV.current && !reduced()) {
            const span = max - min || 1;
            const speed = ((v - lastV.current.v) / span) * 1000 / Math.max(8, t - lastV.current.t); // fraction of the track per second
            const tilt = Math.max(-28, Math.min(28, -speed * 12));
            w.style.setProperty('--mo-tilt', `${tilt.toFixed(1)}deg`);
            if (settle.current) clearTimeout(settle.current);
            settle.current = setTimeout(() => w.style.setProperty('--mo-tilt', '0deg'), 90);
          }
          lastV.current = { v, t };
          onChange?.(e);
        }}
      />
      <span className="mo-range-bubble" aria-hidden="true">
        {format ? format(value) : value}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* 5. Skeleton handoff                                                                         */
/* ------------------------------------------------------------------------------------------ */

/**
 * Shows `skeleton` while loading; when loading ends the content appears through the same sweep as
 * the shimmer. The sweep plays only after a real wait (not when the data was already there).
 */
export function Reveal({ loading, skeleton, children, className }: { loading: boolean; skeleton: ReactNode; children: ReactNode; className?: string }) {
  const waited = useRef(loading);
  if (loading) waited.current = true;
  if (loading) return <>{skeleton}</>;
  return <div className={`${waited.current ? 'mo-reveal' : ''}${className ? ` ${className}` : ''}`.trim() || undefined}>{children}</div>;
}
