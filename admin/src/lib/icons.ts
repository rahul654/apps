// The react-icons sets the portfolio uses, loaded on demand: each set is its own chunk (Simple
// Icons alone is megabytes), so the admin page only downloads the sets a document uses or the
// picker opens. Loaded sets stay in memory for the page's life.
import type { IconType } from 'react-icons';
import { createStore } from '../store/createStore';

export type IconSet = Record<string, IconType>;

export const SETS = {
  Di: { title: 'Devicons', load: () => import('react-icons/di') },
  Si: { title: 'Simple Icons', load: () => import('react-icons/si') },
  Tb: { title: 'Tabler Icons', load: () => import('react-icons/tb') },
  Ai: { title: 'Ant Design Icons', load: () => import('react-icons/ai') },
  Fa: { title: 'Font Awesome 5', load: () => import('react-icons/fa') },
} as const;

export type Prefix = keyof typeof SETS;

export function isPrefix(p: string): p is Prefix {
  return Object.prototype.hasOwnProperty.call(SETS, p);
}

export type SetState = 'loading' | 'error' | IconSet;

export const iconSets = createStore<Partial<Record<Prefix, SetState>>>({});

const pending = new Map<Prefix, Promise<IconSet>>();

function onlyIcons(mod: Record<string, unknown>, prefix: Prefix): IconSet {
  const out: IconSet = {};
  for (const [name, value] of Object.entries(mod)) {
    if (name.startsWith(prefix) && typeof value === 'function') out[name] = value as IconType;
  }
  return out;
}

/** Loads one set (once; a failed load is tried again on the next call). */
export function loadSet(prefix: Prefix): Promise<IconSet> {
  const state = iconSets.get()[prefix];
  if (state && state !== 'loading' && state !== 'error') return Promise.resolve(state);
  const running = pending.get(prefix);
  if (running) return running;
  iconSets.set((s) => ({ ...s, [prefix]: 'loading' }));
  const p = SETS[prefix]
    .load()
    .then((mod) => {
      const set = onlyIcons(mod as Record<string, unknown>, prefix);
      iconSets.set((s) => ({ ...s, [prefix]: set }));
      return set;
    })
    .catch((err: unknown) => {
      iconSets.set((s) => ({ ...s, [prefix]: 'error' }));
      throw err;
    })
    .finally(() => pending.delete(prefix));
  pending.set(prefix, p);
  return p;
}

/** The icon for a name, if its set is loaded: a component, null (set loaded, no such icon) or undefined (not loaded yet). */
export function iconFor(name: string): IconType | null | undefined {
  const prefix = name.slice(0, 2);
  if (!isPrefix(prefix)) return null;
  const state = iconSets.get()[prefix];
  if (!state || state === 'loading' || state === 'error') return undefined;
  return state[name] ?? null;
}

/** Loads every set the names need; then `iconFor` answers for all of them. */
export async function ensureSets(prefixes: readonly string[]): Promise<void> {
  await Promise.all(prefixes.filter(isPrefix).map((p) => loadSet(p)));
}

/** Names in a set that contain every word of the query (case-insensitive), sorted, at most `limit`. */
export function searchIcons(set: IconSet, query: string, limit: number): { names: string[]; total: number } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const all = Object.keys(set)
    .filter((n) => {
      const hay = n.toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  return { names: all.slice(0, limit), total: all.length };
}
