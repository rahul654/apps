import { useEffect } from 'react';
import { iconSets, isPrefix, loadSet } from '../../lib/icons';
import { useStore } from '../../store/createStore';

/** A react-icons icon by name, loading its set on first use. Unknown names show a dashed "?". */
export function Glyph({ name }: { name: string }) {
  const sets = useStore(iconSets);
  const prefix = name.slice(0, 2);
  const known = isPrefix(prefix);
  const state = known ? sets[prefix] : undefined;

  useEffect(() => {
    if (known && !state) loadSet(prefix).catch(() => undefined);
  }, [known, prefix, state]);

  if (!known) return <span className="pf-glyph missing" aria-hidden="true">?</span>;
  if (!state || state === 'loading') return <span className="pf-glyph" aria-hidden="true"><span className="spinner" /></span>;
  if (state === 'error') return <span className="pf-glyph missing" aria-hidden="true">!</span>;
  const Icon = state[name];
  if (!Icon) return <span className="pf-glyph missing" aria-hidden="true">?</span>;
  return (
    <span className="pf-glyph" aria-hidden="true">
      <Icon />
    </span>
  );
}

/** True/false once the set is loaded; undefined while it isn't (or the prefix is unknown: false). */
export function useIconExists(name: string): boolean | undefined {
  const sets = useStore(iconSets);
  const prefix = name.slice(0, 2);
  if (!isPrefix(prefix)) return false;
  const state = sets[prefix];
  if (!state || state === 'loading' || state === 'error') return undefined;
  return !!state[name];
}
