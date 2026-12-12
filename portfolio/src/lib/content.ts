/**
 * The only place that knows where the portfolio content comes from: the apps-admin Apps Script
 * (`PORTFOLIO_CONTENT_URL`, action `portfolioContent`, see admin/apps-script/PROTOCOL.md), a copy of
 * its last good reply in localStorage, and the bundled content.json as the last resort. Everything
 * goes through `parseContent`, so a bad edit anywhere can't reach the page.
 */
import { PORTFOLIO_CONTENT_URL } from '../config';
import type { Content } from '../types';
import { parseContent } from './contentSchema';

export { ContentError, MAX_CHARS, MAX_ITEMS, parseContent } from './contentSchema';

/** Where the shown content came from: the script just now, the saved copy of an earlier reply, or the build. */
export type ContentSource = 'live' | 'cache' | 'bundled';

export interface LoadedContent {
  content: Content;
  source: ContentSource;
  /** The script's save counter; null for the bundled file. */
  revision: number | null;
  /** ISO time of the admin's last save; null for the bundled file. */
  updatedAt: string | null;
}

export const CACHE_KEY = 'portfolio:content-cache:v1';
export const FETCH_TIMEOUT_MS = 8000;

interface CacheEntry {
  revision: number;
  updatedAt: string | null;
  /** ISO time this device stored the copy. */
  savedAt: string;
  content: Content;
}

export interface LoadOptions {
  /** Called when a background refresh brings newer content (or confirms the saved copy is current). */
  onUpdate?: (loaded: LoadedContent) => void;
  url?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readCache(): CacheEntry | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(CACHE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<CacheEntry>;
    if (typeof o.revision !== 'number' || typeof o.savedAt !== 'string') throw new Error('bad cache');
    return {
      revision: o.revision,
      updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : null,
      savedAt: o.savedAt,
      content: parseContent(o.content),
    };
  } catch {
    try {
      store.removeItem(CACHE_KEY);
    } catch {
      /* storage unavailable: nothing to clean up */
    }
    return null;
  }
}

function writeCache(loaded: LoadedContent) {
  const entry: CacheEntry = {
    revision: loaded.revision ?? 0,
    updatedAt: loaded.updatedAt,
    savedAt: new Date().toISOString(),
    content: loaded.content,
  };
  try {
    storage()?.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    /* quota full or storage blocked: the page still works, just without a saved copy */
  }
}

/**
 * Asks the script for the content. Resolves with the parsed content, or null when the script has
 * none yet, can't be reached, times out or replies with something invalid.
 */
async function fetchLive(url: string, timeoutMs: number, fetchImpl: typeof fetch): Promise<LoadedContent | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'portfolioContent' }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const reply = (await res.json()) as Record<string, unknown> | null;
    if (!reply || reply.ok !== true || reply.content == null) return null;
    const revision = reply.revision;
    if (typeof revision !== 'number' || !Number.isInteger(revision)) return null;
    return {
      content: parseContent(reply.content),
      source: 'live',
      revision,
      updatedAt: typeof reply.updatedAt === 'string' ? reply.updatedAt : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function loadBundled(): Promise<LoadedContent> {
  const data: unknown = (await import('../data/content.json')).default;
  return { content: parseContent(data), source: 'bundled', revision: null, updatedAt: null };
}

/**
 * Resolves with the first content to show:
 * - no script URL: the bundled file;
 * - a saved copy exists: that copy at once, then the script is asked in the background and
 *   `onUpdate` gets its reply (new content when the revision changed, else the same one marked live);
 * - otherwise: the script's reply, or the bundled file when it fails, has no content yet or sends a bad one.
 * Rejects only when the bundled file itself is broken.
 */
export async function loadContent(options: LoadOptions = {}): Promise<LoadedContent> {
  const { onUpdate, url = PORTFOLIO_CONTENT_URL, timeoutMs = FETCH_TIMEOUT_MS, fetchImpl = globalThis.fetch } = options;
  if (!url) return loadBundled();

  const cached = readCache();
  if (cached) {
    const fromCache: LoadedContent = { content: cached.content, source: 'cache', revision: cached.revision, updatedAt: cached.updatedAt };
    void fetchLive(url, timeoutMs, fetchImpl).then((live) => {
      if (!live) return;
      if (live.revision === cached.revision) {
        onUpdate?.({ ...fromCache, source: 'live' });
        return;
      }
      writeCache(live);
      onUpdate?.(live);
    });
    return fromCache;
  }

  const live = await fetchLive(url, timeoutMs, fetchImpl);
  if (live) {
    writeCache(live);
    return live;
  }
  return loadBundled();
}
