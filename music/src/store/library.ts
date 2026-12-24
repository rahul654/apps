/**
 * The song list, loaded a page at a time and kept outside React (like the player), so the player
 * can ask for the next page itself when playback runs past the last loaded song.
 *
 * Start: the saved pages (if any) at once, while the script's index is checked in the background;
 * else the script's index + the first page of every category; else the bundled catalog.json through
 * the same paging interface. A reply from a newer revision starts over cleanly (index + first pages)
 * and bumps `generation`; the player keeps the queue it has, so the song playing is never stopped.
 */
import { useSyncExternalStore } from 'react';
import { MUSIC_CATALOG_URL } from '../config';
import { bundledSource, liveSource, type LiveOptions, type MusicSource } from '../lib/musicSource';
import { readPagesCache, removeOldCache, writePagesCache, type PagesCache } from '../lib/pagesCache';
import type { IndexCategory, Song } from '../types';

export const PAGE_SIZE = 30;

/** A song as it appears in a category; the same video can sit in two categories. */
export interface QueueItem {
  categoryId: string;
  song: Song;
}

/** Where the shown list came from: the script just now, the saved copy of an earlier reply, or the build. */
export type CatalogSource = 'live' | 'cache' | 'bundled';

export interface LibraryCategory extends IndexCategory {
  /**
   * The loaded songs, in order. Loading more keeps the existing objects and adds new ones at the
   * end, so the player can find its queue's songs in the longer list.
   */
  items: readonly QueueItem[];
}

export type MoreState = 'loading' | 'error';

export interface LibraryState {
  status: 'loading' | 'ready' | 'error';
  /** Why nothing could be shown (only when even the bundled file is broken). */
  error: string | null;
  source: CatalogSource;
  /** The script's save counter (0 for the bundled file). */
  revision: number;
  updatedAt: string | null;
  generatedAt: string | null;
  categories: readonly LibraryCategory[];
  /** "Load more" per category id; missing = idle. */
  more: Readonly<Record<string, MoreState>>;
  /** Bumped whenever a whole new list replaces the shown one. */
  generation: number;
}

/** A list of songs the player can play through: everything (`all`) or one category (`c:<id>`). */
export type ScopeId = 'all' | `c:${string}`;

export interface Scope {
  id: ScopeId;
  generation: number;
  /** The loaded songs of the scope, category after category. */
  items: readonly QueueItem[];
  /** All songs of the scope, loaded or not. */
  total: number;
  categoryIds: readonly string[];
  /** Index in `items` where each category's songs start. */
  starts: ReadonlyMap<string, number>;
}

export interface LibraryOptions extends LiveOptions {
  /** The script URL; '' = only the bundled file. Defaults to MUSIC_CATALOG_URL. */
  url?: string;
}

function initialState(): LibraryState {
  return { status: 'loading', error: null, source: 'bundled', revision: 0, updatedAt: null, generatedAt: null, categories: [], more: {}, generation: 0 };
}

let state: LibraryState = initialState();
const listeners = new Set<() => void>();
let started = false;
let live: MusicSource | null = null;
let bundled: MusicSource = bundledSource();
const inflight = new Map<string, Promise<boolean>>();
let restarting: Promise<boolean> | null = null;
/** Bumped by resetLibrary, so work started before a reset is ignored. */
let session = 0;

function set(patch: Partial<LibraryState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function getLibrary(): LibraryState {
  return state;
}

export function subscribeLibrary(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLibrary(): LibraryState {
  return useSyncExternalStore(subscribeLibrary, () => state);
}

/* ---------------------------------- scopes ---------------------------------- */

const scopeMemo = new WeakMap<readonly LibraryCategory[], Map<ScopeId, Scope | null>>();

function buildScope(s: LibraryState, id: ScopeId): Scope | null {
  const cats = id === 'all' ? s.categories : s.categories.filter((c) => `c:${c.id}` === id);
  if (id !== 'all' && cats.length === 0) return null;
  const items: QueueItem[] = [];
  const starts = new Map<string, number>();
  let total = 0;
  for (const c of cats) {
    starts.set(c.id, items.length);
    items.push(...c.items);
    total += c.count;
  }
  return { id, generation: s.generation, items: cats.length === 1 ? cats[0].items : items, total, categoryIds: cats.map((c) => c.id), starts };
}

/** The scope's loaded songs; the same object until its categories change. Null for an unknown category. */
export function getScope(id: ScopeId, s: LibraryState = state): Scope | null {
  let byId = scopeMemo.get(s.categories);
  if (!byId) {
    byId = new Map();
    scopeMemo.set(s.categories, byId);
  }
  if (!byId.has(id)) byId.set(id, buildScope(s, id));
  return byId.get(id) ?? null;
}

export function findLibraryCategory(id: string | undefined, s: LibraryState = state): LibraryCategory | null {
  return s.categories.find((c) => c.id === id) ?? null;
}

/** True when the category has songs that aren't loaded yet. */
export function hasMore(categoryId: string, s: LibraryState = state): boolean {
  const c = findLibraryCategory(categoryId, s);
  return !!c && c.items.length < c.count;
}

/* --------------------------------- loading ---------------------------------- */

function toItems(categoryId: string, songs: readonly Song[]): QueueItem[] {
  return songs.map((song) => ({ categoryId, song }));
}

function show(snapshot: PagesCache, source: CatalogSource) {
  set({
    status: 'ready',
    error: null,
    source,
    revision: snapshot.revision,
    updatedAt: snapshot.updatedAt,
    generatedAt: snapshot.generatedAt,
    categories: snapshot.categories.map(({ songs, ...c }) => ({ ...c, items: toItems(c.id, songs) })),
    more: {},
    generation: state.generation + 1,
  });
}

function save() {
  if (state.source === 'bundled') return;
  writePagesCache(
    {
      revision: state.revision,
      updatedAt: state.updatedAt,
      generatedAt: state.generatedAt,
      categories: state.categories.map(({ items, ...c }) => ({ ...c, songs: items.map((i) => i.song) })),
    },
    PAGE_SIZE,
  );
}

/**
 * The index and the first page of every category, all from one revision; null when the source
 * can't answer, has no list yet (revision 0 from the script) or keeps changing between requests.
 */
async function firstPages(src: MusicSource): Promise<PagesCache | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const index = await src.index();
    if (!index || (src.kind === 'live' && index.revision === 0)) return null;
    const pages = await Promise.all(
      index.categories.map((c) =>
        c.count === 0 ? Promise.resolve({ revision: index.revision, total: 0, songs: [] as Song[] }) : src.page(c.id, 0, PAGE_SIZE, index.revision),
      ),
    );
    if (pages.some((p) => p === null)) return null;
    if (pages.some((p) => p!.revision !== index.revision)) continue;
    return {
      revision: index.revision,
      updatedAt: index.updatedAt,
      generatedAt: index.generatedAt,
      categories: index.categories.map((c, i) => ({ ...c, count: pages[i]!.total, songs: pages[i]!.songs })),
    };
  }
  return null;
}

async function showBundled(run: number) {
  try {
    const snapshot = await firstPages(bundled);
    if (run !== session) return;
    if (!snapshot) throw new Error('The bundled song list has no pages.');
    show(snapshot, 'bundled');
  } catch (err) {
    if (run === session) set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
  }
}

/** Replaces the shown list with the script's current revision. False when the script didn't answer. */
function restart(run: number): Promise<boolean> {
  restarting ??= (async () => {
    const fresh = live ? await firstPages(live) : null;
    if (run !== session || !fresh) return false;
    show(fresh, 'live');
    save();
    return true;
  })().finally(() => {
    restarting = null;
  });
  return restarting;
}

/** With the saved copy on screen: ask the script whether it's still current. */
async function refresh(run: number) {
  const index = live ? await live.index() : null;
  if (run !== session || !index || index.revision === 0) return;
  if (index.revision === state.revision) set({ source: 'live' });
  else await restart(run);
}

async function boot(run: number) {
  removeOldCache();
  if (!live) return showBundled(run);
  const cached = readPagesCache();
  if (cached) {
    show(cached, 'cache');
    void refresh(run);
    return;
  }
  const fresh = await firstPages(live);
  if (run !== session) return;
  if (fresh) {
    show(fresh, 'live');
    save();
    return;
  }
  await showBundled(run);
}

/**
 * Starts loading once (later calls return at once). Resolves when the first list is on screen
 * (or failed); a background refresh of a saved copy may still follow.
 */
export function startLibrary(options: LibraryOptions = {}): Promise<void> {
  if (started) return Promise.resolve();
  started = true;
  const url = options.url ?? MUSIC_CATALOG_URL;
  live = url ? liveSource(url, options) : null;
  return boot(session);
}

/** After an error: try everything again. */
export function retryLibrary() {
  started = false;
  session++;
  set({ status: 'loading', error: null });
  void startLibrary();
}

function setMore(categoryId: string, value: MoreState | null) {
  const more = { ...state.more };
  if (value) more[categoryId] = value;
  else delete more[categoryId];
  set({ more });
}

/**
 * Loads the category's next page and appends it. Resolves true when songs were added; false when
 * there's nothing more, the request failed (the button then offers a retry) or the reply came from a
 * newer revision (the whole list then starts over). One request per category at a time.
 */
export function loadMore(categoryId: string): Promise<boolean> {
  const running = inflight.get(categoryId);
  if (running) return running;
  const category = findLibraryCategory(categoryId);
  if (state.status !== 'ready' || !category || category.items.length >= category.count) return Promise.resolve(false);
  const run = session;
  const { generation, revision } = state;
  const src = state.source === 'bundled' ? bundled : live;
  if (!src) return Promise.resolve(false);
  const offset = category.items.length;
  const job = (async () => {
    setMore(categoryId, 'loading');
    let page = null;
    try {
      page = await src.page(categoryId, offset, PAGE_SIZE, revision);
    } catch {
      page = null;
    }
    if (run !== session || state.generation !== generation) return false;
    if (!page) {
      setMore(categoryId, 'error');
      return false;
    }
    if (page.revision !== revision) {
      setMore(categoryId, null);
      if (!(await restart(run)) && run === session && state.generation === generation) setMore(categoryId, 'error');
      return false;
    }
    const added = toItems(categoryId, page.songs);
    const count = added.length === 0 ? offset : page.total;
    const categories = state.categories.map((c) => (c.id === categoryId ? { ...c, count, items: [...c.items, ...added] } : c));
    const more = { ...state.more };
    delete more[categoryId];
    set({ categories, more, source: src.kind === 'live' ? 'live' : state.source });
    save();
    return added.length > 0;
  })().finally(() => inflight.delete(categoryId));
  inflight.set(categoryId, job);
  return job;
}

/** Tests: forget everything; the next startLibrary() starts from scratch. */
export function resetLibrary() {
  session++;
  started = false;
  live = null;
  bundled = bundledSource();
  inflight.clear();
  restarting = null;
  state = initialState();
  listeners.forEach((l) => l());
}
