import { useEffect, useState } from 'react';

/**
 * True once `active` has lasted `delayMs`. Used for the skeleton handoff: a saved copy or the bundled
 * list arrives within a frame or two, so neither the skeleton nor the reveal sweep shows for it.
 */
export function useSlow(active: boolean, delayMs = 150): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), delayMs);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [active, delayMs]);
  return active && slow;
}
