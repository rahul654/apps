/**
 * Tests only: an in-memory stand-in for the apps-admin script's public music actions
 * (`musicIndex`, `musicPage`, admin/apps-script/PROTOCOL.md), used as `fetch`, so no test touches
 * the network. `failing` makes every call fail like an unreachable script.
 */
import type { Catalog, Song } from '../types';

export interface ScriptCall {
  action: string;
  category?: string;
  offset?: number;
  limit?: number;
  revision?: number;
}

export interface FakeScript {
  fetch: typeof fetch;
  calls: ScriptCall[];
  catalog: Catalog | null;
  revision: number;
  updatedAt: string | null;
  failing: boolean;
  /** Replies for the next page requests instead of the real slice (e.g. an invalid page). */
  pageOverride: ((call: ScriptCall) => unknown) | null;
  /** Holds page replies until `release()` is called. */
  holdPages: boolean;
  release: () => void;
  pages: () => ScriptCall[];
}

export function makeSong(n: number, overrides: Partial<Song> = {}): Song {
  return {
    videoId: `song${String(n).padStart(7, '0')}`,
    title: `Song ${n}`,
    name: `Song ${n}`,
    artist: '',
    duration: 200,
    source: 'heatmap',
    heatmap: [],
    segments: [{ rank: 1, start: 20, end: 50, score: 1 }],
    ...overrides,
  };
}

export function fakeScript(catalog: Catalog | null, revision = 3, updatedAt: string | null = '2026-12-10T08:00:00.000Z'): FakeScript {
  const held: (() => void)[] = [];
  const script: FakeScript = {
    calls: [],
    catalog,
    revision,
    updatedAt,
    failing: false,
    pageOverride: null,
    holdPages: false,
    release: () => held.splice(0).forEach((go) => go()),
    pages: () => script.calls.filter((c) => c.action === 'musicPage'),
    fetch: async (_url, init) => {
      const call = JSON.parse(String(init?.body)) as ScriptCall;
      script.calls.push(call);
      if (script.failing) throw new TypeError('Failed to fetch');
      const answer = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
      const c = script.catalog;
      if (call.action === 'musicIndex') {
        return answer({
          ok: true,
          revision: script.revision,
          updatedAt: script.updatedAt,
          generatedAt: c ? c.generatedAt : null,
          categories: c ? c.categories.map((x) => ({ id: x.id, title: x.title, playlistId: x.playlistId, count: x.songs.length })) : [],
        });
      }
      if (call.action === 'musicPage') {
        if (script.holdPages) await new Promise<void>((go) => held.push(go));
        if (script.pageOverride) return answer(script.pageOverride(call));
        const category = c?.categories.find((x) => x.id === call.category);
        if (!category) return answer({ ok: false, error: 'missing' });
        const offset = call.offset ?? 0;
        const limit = call.limit ?? 30;
        return answer({ ok: true, revision: script.revision, category: category.id, offset, total: category.songs.length, songs: category.songs.slice(offset, offset + limit) });
      }
      return answer({ ok: false, error: 'bad-request' });
    },
  };
  return script;
}
