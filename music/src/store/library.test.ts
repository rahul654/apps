// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import bundled from '../data/catalog.json';
import { OLD_CACHE_KEY, PAGES_CACHE_KEY } from '../lib/pagesCache';
import { fakeScript, makeSong, type FakeScript } from '../testing/fakeScript';
import type { Catalog } from '../types';
import { getLibrary, getScope, hasMore, loadMore, PAGE_SIZE, resetLibrary, startLibrary } from './library';

const URL = 'https://script.test/exec';

function catalog(prefix = 'Song', hindi = 35, pop = 3): Catalog {
  const songs = (from: number, n: number) => Array.from({ length: n }, (_, i) => makeSong(from + i, { name: `${prefix} ${from + i}` }));
  return {
    version: 1,
    generatedAt: '2026-12-10',
    categories: [
      { id: 'new-hindi', title: 'New Hindi Hits', playlistId: 'PL1', songs: songs(1, hindi) },
      { id: 'english-pop', title: 'English Pop', playlistId: 'PL2', songs: songs(100, pop) },
      { id: 'retro', title: 'Retro', playlistId: 'PL3', songs: [] },
    ],
  };
}

const flush = async (times = 5) => {
  for (let i = 0; i < times; i++) await new Promise((r) => setTimeout(r, 0));
};

const names = (id: string) => getLibrary().categories.find((c) => c.id === id)!.items.map((i) => i.song.name);
const cache = () => JSON.parse(localStorage.getItem(PAGES_CACHE_KEY) ?? 'null') as { revision: number; categories: { id: string; count: number; songs: unknown[] }[] } | null;

let script: FakeScript;
const start = () => startLibrary({ url: URL, fetchImpl: script.fetch, timeoutMs: 1000 });

beforeEach(() => {
  localStorage.clear();
  resetLibrary();
  script = fakeScript(catalog());
});
afterEach(() => {
  resetLibrary();
  vi.restoreAllMocks();
});

describe('first pages', () => {
  it('loads the index, then the first page of each category with songs, from one revision', async () => {
    await start();
    const lib = getLibrary();
    expect(lib).toMatchObject({ status: 'ready', source: 'live', revision: 3, updatedAt: '2026-12-10T08:00:00.000Z', generatedAt: '2026-12-10' });
    expect(script.calls[0]).toEqual({ action: 'musicIndex' });
    expect(script.pages()).toEqual([
      { action: 'musicPage', category: 'new-hindi', offset: 0, limit: PAGE_SIZE, revision: 3 },
      { action: 'musicPage', category: 'english-pop', offset: 0, limit: PAGE_SIZE, revision: 3 },
    ]);
    expect(lib.categories.map((c) => [c.id, c.count, c.items.length])).toEqual([
      ['new-hindi', 35, 30],
      ['english-pop', 3, 3],
      ['retro', 0, 0],
    ]);
    expect(hasMore('new-hindi')).toBe(true);
    expect(hasMore('english-pop')).toBe(false);
    const all = getScope('all')!;
    expect(all.total).toBe(38);
    expect(all.items).toHaveLength(33);
    expect(all.starts.get('english-pop')).toBe(30);
    expect(getScope('all')).toBe(all);
    expect(getScope('c:nope')).toBeNull();
  });

  it('load more appends the next page; the last page is partial and then there is no more', async () => {
    await start();
    const before = getLibrary().categories[0].items;
    expect(await loadMore('new-hindi')).toBe(true);
    expect(script.pages().at(-1)).toEqual({ action: 'musicPage', category: 'new-hindi', offset: 30, limit: PAGE_SIZE, revision: 3 });
    const after = getLibrary().categories[0].items;
    expect(after).toHaveLength(35);
    expect(after.slice(0, 30).every((item, i) => item === before[i])).toBe(true);
    expect(names('new-hindi').at(-1)).toBe('Song 35');
    expect(hasMore('new-hindi')).toBe(false);
    const calls = script.calls.length;
    expect(await loadMore('new-hindi')).toBe(false);
    expect(script.calls.length).toBe(calls);
  });

  it('one request per category at a time, with a loading state', async () => {
    await start();
    script.holdPages = true;
    const a = loadMore('new-hindi');
    const b = loadMore('new-hindi');
    expect(b).toBe(a);
    await flush();
    expect(getLibrary().more['new-hindi']).toBe('loading');
    script.release();
    await a;
    expect(getLibrary().more['new-hindi']).toBeUndefined();
    expect(script.pages().filter((p) => p.offset === 30)).toHaveLength(1);
  });

  it('a failed or invalid page is an error for that request only; trying again works', async () => {
    await start();
    script.failing = true;
    expect(await loadMore('new-hindi')).toBe(false);
    expect(getLibrary().more['new-hindi']).toBe('error');
    expect(names('new-hindi')).toHaveLength(30);
    script.failing = false;
    script.pageOverride = (call) => ({ ok: true, revision: 3, category: call.category, offset: call.offset, total: 35, songs: [{ videoId: 'bad' }] });
    expect(await loadMore('new-hindi')).toBe(false);
    expect(getLibrary().more['new-hindi']).toBe('error');
    script.pageOverride = null;
    expect(await loadMore('new-hindi')).toBe(true);
    expect(getLibrary().more['new-hindi']).toBeUndefined();
    expect(names('new-hindi')).toHaveLength(35);
  });

  it('a page from a newer revision starts over cleanly with the new index and first pages', async () => {
    await start();
    const generation = getLibrary().generation;
    script.catalog = catalog('New', 40, 2);
    script.revision = 4;
    script.updatedAt = '2026-12-11T08:00:00.000Z';
    expect(await loadMore('new-hindi')).toBe(false);
    const lib = getLibrary();
    expect(lib.generation).toBe(generation + 1);
    expect(lib).toMatchObject({ revision: 4, updatedAt: '2026-12-11T08:00:00.000Z', source: 'live', more: {} });
    expect(lib.categories.map((c) => [c.id, c.count, c.items.length])).toEqual([
      ['new-hindi', 40, 30],
      ['english-pop', 2, 2],
      ['retro', 0, 0],
    ]);
    expect(names('new-hindi')[0]).toBe('New 1');
    expect(cache()!.revision).toBe(4);
  });

  it('an unreachable script, a script with no list yet (revision 0) or a bad first page falls back to the bundled file', async () => {
    script.failing = true;
    await start();
    expect(getLibrary()).toMatchObject({ status: 'ready', source: 'bundled', revision: 0 });
    expect(getLibrary().categories.map((c) => c.count)).toEqual(bundled.categories.map((c) => c.songs.length));

    resetLibrary();
    script = fakeScript(null, 0, null);
    await start();
    expect(getLibrary().source).toBe('bundled');
    expect(script.pages()).toEqual([]);

    resetLibrary();
    script = fakeScript(catalog());
    script.pageOverride = () => ({ ok: true, revision: 3, category: 'wrong', offset: 0, total: 1, songs: [] });
    await start();
    expect(getLibrary().source).toBe('bundled');
    expect(cache()).toBeNull();
  });

  it('the bundled file pages exactly like the script: load more appends the next 30', async () => {
    await startLibrary({ url: '', fetchImpl: script.fetch });
    expect(script.calls).toEqual([]);
    const first = bundled.categories[0];
    expect(getLibrary().source).toBe('bundled');
    expect(names(first.id)).toEqual(first.songs.slice(0, PAGE_SIZE).map((s) => s.name));
    expect(await loadMore(first.id)).toBe(true);
    expect(names(first.id)).toEqual(first.songs.slice(0, 2 * PAGE_SIZE).map((s) => s.name));
    expect(script.calls).toEqual([]);
    expect(cache()).toBeNull();
  });
});

describe('saved pages', () => {
  it('every loaded page is saved per revision; the old whole-catalog key is removed', async () => {
    localStorage.setItem(OLD_CACHE_KEY, '{"revision":1}');
    await start();
    expect(localStorage.getItem(OLD_CACHE_KEY)).toBeNull();
    expect(cache()!.categories.map((c) => [c.id, c.count, c.songs.length])).toEqual([
      ['new-hindi', 35, 30],
      ['english-pop', 3, 3],
      ['retro', 0, 0],
    ]);
    await loadMore('new-hindi');
    expect(cache()!.categories[0].songs).toHaveLength(35);
  });

  it('shows the saved pages at once, then marks them live when the index has the same revision', async () => {
    await start();
    await loadMore('new-hindi');
    resetLibrary();
    script.calls = [];
    script.holdPages = true;
    await start();
    expect(getLibrary()).toMatchObject({ status: 'ready', source: 'cache', revision: 3 });
    expect(names('new-hindi')).toHaveLength(35);
    await flush();
    expect(getLibrary().source).toBe('live');
    expect(script.calls).toEqual([{ action: 'musicIndex' }]);
  });

  it('a newer revision in the background replaces the saved pages', async () => {
    await start();
    resetLibrary();
    script.catalog = catalog('New', 31, 1);
    script.revision = 9;
    await start();
    expect(getLibrary().source).toBe('cache');
    expect(names('new-hindi')[0]).toBe('Song 1');
    await flush(10);
    expect(getLibrary()).toMatchObject({ source: 'live', revision: 9 });
    expect(names('new-hindi')[0]).toBe('New 1');
    expect(cache()!.revision).toBe(9);
  });

  it('with the script unreachable the saved pages stay, and loading more reports an error', async () => {
    await start();
    resetLibrary();
    script.failing = true;
    await start();
    await flush();
    expect(getLibrary().source).toBe('cache');
    expect(await loadMore('new-hindi')).toBe(false);
    expect(getLibrary().more['new-hindi']).toBe('error');
  });

  it('a broken saved copy is dropped and the script is asked directly', async () => {
    localStorage.setItem(PAGES_CACHE_KEY, JSON.stringify({ v: 1, revision: 2, updatedAt: null, generatedAt: null, categories: [{ id: 'x', title: 'X', playlistId: '', count: 1, songs: [{}] }] }));
    await start();
    expect(getLibrary()).toMatchObject({ source: 'live', revision: 3 });
  });

  it('a full storage quota keeps the first pages, or nothing, and the page still works', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    await start();
    setItem.mockImplementation((_key: string, value: string) => {
      if (value.length > 3000) throw new DOMException('full', 'QuotaExceededError');
    });
    expect(await loadMore('new-hindi')).toBe(true);
    expect(names('new-hindi')).toHaveLength(35);
    expect(localStorage.getItem(PAGES_CACHE_KEY)).toBeNull();
  });
});
