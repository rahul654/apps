import { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from '../../hooks/media';

const INTERVAL_MS = 3200;

/**
 * The hero's title lines, one at a time with a short fade. All lines share one grid cell, so the box is
 * as wide as the longest and nothing around it moves. Screen readers get the whole list once; with
 * reduced motion only the first line is shown.
 */
export default function RotatingText({ items }: { items: string[] }) {
  const lines = items.map((t) => t.trim()).filter(Boolean);
  const reduced = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (lines.length < 2 || reduced) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % lines.length), INTERVAL_MS);
    return () => clearInterval(timer);
  }, [lines.length, reduced]);

  const current = reduced ? 0 : index % Math.max(lines.length, 1);
  return (
    <span className="rotating">
      <span className="sr-only">{lines.join(', ')}</span>
      <span className="rotating-stack" aria-hidden="true">
        {lines.map((line, i) => (
          <span key={i} className={`rotating-item${i === current ? ' is-current' : ''}`}>
            {line}
          </span>
        ))}
      </span>
    </span>
  );
}
