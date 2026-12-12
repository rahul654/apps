// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import bundled from '../data/content.json';
import { CACHE_KEY, loadContent, type LoadedContent } from './content';
import type { Content } from '../types';

const URL = 'https://script.example/exec';

function content(title: string): Content {
  return { ...(structuredClone(bundled) as Content), documentTitle: title };
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function fetchReturning(...responses: (() => Response | Promise<Response>)[]) {
  return vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => {
    const next = responses.shift();
    if (!next) throw new Error('unexpected fetch');
    return next();
  });
}

function saveCache(c: unknown, revision: number) {
  localStorage.setItem(CACHE_KEY, JSON.stringify({ revision, updatedAt: '2026-12-09T10:00:00.000Z', savedAt: '2026-12-09T10:00:01.000Z', content: c }));
}

function cached() {
  const raw = localStorage.getItem(CACHE_KEY);
  return raw ? (JSON.parse(raw) as { revision: number; savedAt: string; updatedAt: string; content: Content }) : null;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('loadContent', () => {
  it('without a URL uses the bundled file and never fetches', async () => {
    const fetchImpl = fetchReturning();
    const loaded = await loadContent({ url: '', fetchImpl });
    expect(loaded).toMatchObject({ source: 'bundled', revision: null, updatedAt: null });
    expect(loaded.content).toEqual(bundled);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('a live reply is shown and saved; the request is a text/plain POST of portfolioContent', async () => {
    const fetchImpl = fetchReturning(() => reply({ ok: true, content: content('Live'), revision: 5, updatedAt: '2026-12-10T09:00:00.000Z' }));
    const loaded = await loadContent({ url: URL, fetchImpl });
    expect(loaded).toMatchObject({ source: 'live', revision: 5, updatedAt: '2026-12-10T09:00:00.000Z' });
    expect(loaded.content.documentTitle).toBe('Live');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(URL);
    expect(init).toMatchObject({ method: 'POST', body: '{"action":"portfolioContent"}' });
    expect((init!.headers as Record<string, string>)['Content-Type']).toMatch(/^text\/plain/);
    expect(cached()).toMatchObject({ revision: 5, updatedAt: '2026-12-10T09:00:00.000Z', content: content('Live') });
    expect(typeof cached()!.savedAt).toBe('string');
  });

  it('unknown keys in a live reply are dropped before showing and saving', async () => {
    const extra = { ...content('Live'), imagesLink: { project1: 'https://x' } };
    const fetchImpl = fetchReturning(() => reply({ ok: true, content: extra, revision: 1, updatedAt: null }));
    const loaded = await loadContent({ url: URL, fetchImpl });
    expect(loaded.content).not.toHaveProperty('imagesLink');
    expect(cached()!.content).not.toHaveProperty('imagesLink');
  });

  it('a failed request falls back to the saved copy', async () => {
    saveCache(content('Saved'), 4);
    const fetchImpl = fetchReturning(() => Promise.reject(new TypeError('Failed to fetch')));
    const onUpdate = vi.fn();
    const loaded = await loadContent({ url: URL, fetchImpl, onUpdate });
    expect(loaded).toMatchObject({ source: 'cache', revision: 4 });
    expect(loaded.content.documentTitle).toBe('Saved');
    await flush();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(cached()!.revision).toBe(4);
  });

  it('a failed request with no saved copy falls back to the bundled file', async () => {
    const fetchImpl = fetchReturning(() => reply({ ok: false, error: 'server' }, 500));
    expect((await loadContent({ url: URL, fetchImpl })).source).toBe('bundled');
    expect(cached()).toBeNull();
  });

  it('an invalid live reply is never shown or saved', async () => {
    const bad = { ...content('Bad'), githubProfile: 'not a link' };
    const fetchImpl = fetchReturning(
      () => reply({ ok: true, content: bad, revision: 2, updatedAt: '2026-12-10T09:00:00.000Z' }),
      () => new Response('<html>not json</html>', { status: 200 }),
      () => reply({ ok: true, content: content('No revision') }),
      () => reply({ ok: false, error: 'bad-request' }),
    );
    for (let i = 0; i < 4; i++) expect((await loadContent({ url: URL, fetchImpl })).source).toBe('bundled');
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(cached()).toBeNull();
  });

  it('null content (nothing saved on the admin page yet) uses the bundled file', async () => {
    const fetchImpl = fetchReturning(() => reply({ ok: true, content: null, revision: 0, updatedAt: null }));
    expect((await loadContent({ url: URL, fetchImpl })).source).toBe('bundled');
    expect(cached()).toBeNull();
  });

  it('gives up after the timeout and uses the bundled file', async () => {
    let aborted = false;
    const fetchImpl = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => {
            aborted = true;
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    const started = Date.now();
    expect((await loadContent({ url: URL, fetchImpl, timeoutMs: 30 })).source).toBe('bundled');
    expect(aborted).toBe(true);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('a saved copy shows at once; a newer revision from the background refresh replaces it', async () => {
    saveCache(content('Saved'), 4);
    let answer: (r: Response) => void = () => {};
    const fetchImpl = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)));
    const updates: LoadedContent[] = [];
    const first = await loadContent({ url: URL, fetchImpl, onUpdate: (u) => updates.push(u) });
    expect(first).toMatchObject({ source: 'cache', revision: 4 });
    expect(first.content.documentTitle).toBe('Saved');
    expect(updates).toEqual([]);

    answer(reply({ ok: true, content: content('Newer'), revision: 6, updatedAt: '2026-12-10T11:00:00.000Z' }));
    await flush();
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ source: 'live', revision: 6, updatedAt: '2026-12-10T11:00:00.000Z' });
    expect(updates[0].content.documentTitle).toBe('Newer');
    expect(cached()).toMatchObject({ revision: 6 });
  });

  it('the same revision from the background refresh only marks the saved copy live', async () => {
    saveCache(content('Saved'), 4);
    const fetchImpl = fetchReturning(() => reply({ ok: true, content: content('Same'), revision: 4, updatedAt: '2026-12-09T10:00:00.000Z' }));
    const onUpdate = vi.fn();
    await loadContent({ url: URL, fetchImpl, onUpdate });
    await flush();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toMatchObject({ source: 'live', revision: 4 });
    expect(onUpdate.mock.calls[0][0].content.documentTitle).toBe('Saved');
    expect(cached()!.savedAt).toBe('2026-12-09T10:00:01.000Z');
  });

  it('an invalid background reply keeps the saved copy', async () => {
    saveCache(content('Saved'), 4);
    const fetchImpl = fetchReturning(() => reply({ ok: true, content: { ...content('Bad'), titles: [] }, revision: 7, updatedAt: null }));
    const onUpdate = vi.fn();
    await loadContent({ url: URL, fetchImpl, onUpdate });
    await flush();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(cached()!.revision).toBe(4);
  });

  it('a broken saved copy is deleted and the script is asked instead', async () => {
    saveCache({ ...content('Broken'), version: 9 }, 3);
    const fetchImpl = fetchReturning(() => reply({ ok: true, content: content('Live'), revision: 8, updatedAt: null }));
    const loaded = await loadContent({ url: URL, fetchImpl });
    expect(loaded).toMatchObject({ source: 'live', revision: 8 });
    expect(cached()).toMatchObject({ revision: 8 });

    localStorage.setItem(CACHE_KEY, '{not json');
    const offline = fetchReturning(() => Promise.reject(new TypeError('offline')));
    expect((await loadContent({ url: URL, fetchImpl: offline })).source).toBe('bundled');
    expect(localStorage.getItem(CACHE_KEY)).toBeNull();
  });

  it('works when localStorage throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const fetchImpl = fetchReturning(() => reply({ ok: true, content: content('Live'), revision: 2, updatedAt: null }));
    expect((await loadContent({ url: URL, fetchImpl })).source).toBe('live');
  });
});
