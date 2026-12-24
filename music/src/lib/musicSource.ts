/**
 * Where song data comes from, behind one paging interface: the apps-admin Apps Script
 * (`musicIndex` / `musicPage`, see admin/apps-script/PROTOCOL.md "Music pages") or the bundled
 * src/data/catalog.json, sliced locally the same way. The page code can't tell them apart, so
 * "Load more" works the same with either.
 */
import { parseCatalog, parseIndex, parsePage } from './catalog';
import type { Catalog, MusicIndex, MusicPage } from '../types';

export interface MusicSource {
  kind: 'live' | 'bundled';
  /** The categories and their full song counts; null when the source can't answer (or sent something invalid). */
  index(): Promise<MusicIndex | null>;
  /** Songs `offset..offset+limit` of a category; null on any failure or an invalid reply. */
  page(category: string, offset: number, limit: number, revision: number): Promise<MusicPage | null>;
}

export const FETCH_TIMEOUT_MS = 8000;

export interface LiveOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** POSTs `body` as text/plain JSON (a CORS-simple request) and returns the reply when it has `ok: true`. */
async function post(url: string, body: Record<string, unknown>, timeoutMs: number, fetchImpl: typeof fetch): Promise<Record<string, unknown> | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const reply = (await res.json()) as unknown;
    if (typeof reply !== 'object' || reply === null || (reply as Record<string, unknown>).ok !== true) return null;
    return reply as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function liveSource(url: string, options: LiveOptions = {}): MusicSource {
  const { timeoutMs = FETCH_TIMEOUT_MS } = options;
  const fetchImpl = (...args: Parameters<typeof fetch>) => (options.fetchImpl ?? globalThis.fetch)(...args);
  return {
    kind: 'live',
    async index() {
      const reply = await post(url, { action: 'musicIndex' }, timeoutMs, fetchImpl);
      if (!reply) return null;
      try {
        return parseIndex(reply);
      } catch {
        return null;
      }
    },
    async page(category, offset, limit, revision) {
      const reply = await post(url, { action: 'musicPage', category, offset, limit, revision }, timeoutMs, fetchImpl);
      if (!reply) return null;
      try {
        return parsePage(reply, { category, offset, limit });
      } catch {
        return null;
      }
    },
  };
}

let bundled: Promise<Catalog> | null = null;

/** The bundled catalog.json (its own chunk, loaded on first use). Rejects only if the file itself is broken. */
export function loadBundledCatalog(): Promise<Catalog> {
  bundled ??= import('../data/catalog.json').then((m) => parseCatalog(m.default as unknown));
  bundled.catch(() => {
    bundled = null;
  });
  return bundled;
}

/** The bundled file served page by page. Its revision is always 0; a broken file rejects (not null). */
export function bundledSource(load: () => Promise<Catalog> = loadBundledCatalog): MusicSource {
  return {
    kind: 'bundled',
    async index() {
      const catalog = await load();
      return {
        revision: 0,
        updatedAt: null,
        generatedAt: catalog.generatedAt,
        categories: catalog.categories.map((c) => ({ id: c.id, title: c.title, playlistId: c.playlistId, count: c.songs.length })),
      };
    },
    async page(category, offset, limit) {
      const catalog = await load();
      const c = catalog.categories.find((x) => x.id === category);
      if (!c) return null;
      return { revision: 0, category, offset, total: c.songs.length, songs: c.songs.slice(offset, offset + limit) };
    },
  };
}
