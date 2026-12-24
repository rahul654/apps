/**
 * The saved copy of the script's song list: the index and every page loaded so far, for one
 * revision, in localStorage `music:pages-cache:v1`. With it the page opens at once and still works
 * when the script can't be reached. Only script data is saved (never the bundled file).
 */
import { CatalogError, parseIndex, parseSong } from './catalog';
import type { IndexCategory, Song } from '../types';

export const PAGES_CACHE_KEY = 'music:pages-cache:v1';
/** The whole-catalog copy older versions kept; removed on start. */
export const OLD_CACHE_KEY = 'music:catalog-cache:v1';

export interface CachedCategory extends IndexCategory {
  /** The loaded songs, from the start of the category: songs 0..n-1 with n ≤ count. */
  songs: Song[];
}

export interface PagesCache {
  revision: number;
  updatedAt: string | null;
  generatedAt: string | null;
  categories: CachedCategory[];
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function remove(key: string) {
  try {
    storage()?.removeItem(key);
  } catch {
    /* storage blocked: nothing to clean up */
  }
}

export function removeOldCache() {
  remove(OLD_CACHE_KEY);
}

/** The saved copy, or null (a broken one is deleted). */
export function readPagesCache(): PagesCache | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(PAGES_CACHE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (o.v !== 1 || !Array.isArray(o.categories)) throw new CatalogError('bad cache');
    const rawCategories = o.categories as Record<string, unknown>[];
    const index = parseIndex(o);
    const categories = index.categories.map((c, i) => {
      const list = rawCategories[i]?.songs;
      if (!Array.isArray(list) || list.length > c.count) throw new CatalogError('bad cache');
      return { ...c, songs: list.map((s, j) => parseSong(s, `cache.categories[${i}].songs[${j}]`)) };
    });
    return { revision: index.revision, updatedAt: index.updatedAt, generatedAt: index.generatedAt, categories };
  } catch {
    remove(PAGES_CACHE_KEY);
    return null;
  }
}

function serialise(cache: PagesCache, maxPerCategory: number): string {
  return JSON.stringify({
    v: 1,
    revision: cache.revision,
    updatedAt: cache.updatedAt,
    generatedAt: cache.generatedAt,
    savedAt: new Date().toISOString(),
    categories: cache.categories.map((c) => ({ ...c, songs: c.songs.slice(0, maxPerCategory) })),
  });
}

/**
 * Saves the copy. When the storage quota is full it keeps only the first page of each category,
 * and when even that doesn't fit it removes the copy, so a stale one is never left behind.
 */
export function writePagesCache(cache: PagesCache, firstPage: number) {
  const store = storage();
  if (!store) return;
  for (const max of [Infinity, firstPage]) {
    try {
      store.setItem(PAGES_CACHE_KEY, serialise(cache, max));
      return;
    } catch {
      /* quota full or storage blocked: try a smaller copy */
    }
  }
  remove(PAGES_CACHE_KEY);
}
