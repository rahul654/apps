/**
 * Icons named in the content ("DiReact", "AiFillGithub", …) come from five react-icons sets. Each set
 * is its own lazily loaded chunk (Simple Icons alone is megabytes), so the page downloads only the
 * sets the content uses. Unknown names (wrong prefix, or not in the set) are skipped silently.
 *
 * Nothing else in the app may import these five sets statically: Rollup would then put the whole
 * set in the main bundle. The navbar's Ant Design icons are copied into components/navIcons.tsx.
 */
import { useEffect, useState } from 'react';
import type { IconType } from 'react-icons';

export type IconSet = Record<string, IconType>;

export const ICON_SETS = {
  Di: () => import('react-icons/di'),
  Si: () => import('react-icons/si'),
  Tb: () => import('react-icons/tb'),
  Ai: () => import('react-icons/ai'),
  Fa: () => import('react-icons/fa'),
} as const;

export type IconPrefix = keyof typeof ICON_SETS;

/** The set a name belongs to ("SiRedis" → "Si"), or null for names outside the five sets. */
export function iconPrefix(name: string): IconPrefix | null {
  const m = /^(Di|Si|Tb|Ai|Fa)[A-Za-z0-9]+$/.exec(name);
  return m ? (m[1] as IconPrefix) : null;
}

const pending = new Map<IconPrefix, Promise<IconSet>>();

/** Loads one set once; a failed load is tried again on the next call. */
export function loadIconSet(prefix: IconPrefix): Promise<IconSet> {
  let p = pending.get(prefix);
  if (!p) {
    p = ICON_SETS[prefix]().then(
      (mod) => mod as unknown as IconSet,
      (err: unknown) => {
        pending.delete(prefix);
        throw err;
      },
    );
    pending.set(prefix, p);
  }
  return p;
}

/** Looks up every name; the result holds only the names that exist. A set that fails to load counts as empty. */
export async function resolveIcons(names: readonly string[]): Promise<Map<string, IconType>> {
  const prefixes = [...new Set(names.map(iconPrefix).filter((p): p is IconPrefix => p !== null))];
  const sets = new Map<IconPrefix, IconSet>();
  await Promise.all(
    prefixes.map((prefix) =>
      loadIconSet(prefix).then(
        (set) => void sets.set(prefix, set),
        () => undefined,
      ),
    ),
  );
  const found = new Map<string, IconType>();
  for (const name of names) {
    const prefix = iconPrefix(name);
    const set = prefix ? sets.get(prefix) : undefined;
    if (set && Object.hasOwn(set, name) && typeof set[name] === 'function') found.set(name, set[name]);
  }
  return found;
}

/**
 * The icons for `names` once their sets have loaded: empty at first; after a change of names, the
 * previous result until the new one is ready (callers render by name, so stale entries never show).
 */
export function useIcons(names: readonly string[]): Map<string, IconType> {
  const key = names.join('\n');
  const [icons, setIcons] = useState<Map<string, IconType>>(() => new Map());
  useEffect(() => {
    let live = true;
    void resolveIcons(key ? key.split('\n') : []).then((found) => {
      if (live) setIcons(found);
    });
    return () => {
      live = false;
    };
  }, [key]);
  return icons;
}
