import { describe, expect, it } from 'vitest';
import type { Catalog, Song } from '../types';
import { CatalogError, countSongs, locate, parseCatalog, parseSong } from './catalog';

import musicCatalogJson from '../../../music/src/data/catalog.json';

// Read-only: the music page's real catalog (written by its extract script).
const musicCatalog: unknown = JSON.parse(JSON.stringify(musicCatalogJson));

const manual: Song = {
  videoId: 'abcdefghijk',
  title: 'Artist - Song',
  name: 'Song',
  artist: 'Artist',
  duration: 200,
  source: 'manual',
  heatmap: [],
  segments: [{ rank: 1, start: 60, end: 90, score: 1, edited: true }],
};

function base(): Catalog {
  return {
    version: 1,
    generatedAt: '2026-12-10',
    categories: [
      {
        id: 'new-hindi',
        title: 'New Hindi',
        playlistId: '',
        songs: [
          {
            videoId: 'i96UO8-GFvw',
            title: 'T',
            name: 'N',
            artist: '',
            duration: 265,
            source: 'heatmap',
            heatmap: [1, 0.5, 0],
            segments: [
              { rank: 1, start: 38, end: 68, score: 0.93 },
              { rank: 2, start: 150, end: 178, score: 0.8 },
            ],
          },
          structuredClone(manual),
        ],
      },
    ],
  };
}

function rejects(mutate: (c: Record<string, any>) => void, path: string) {
  const c = base() as unknown as Record<string, any>;
  mutate(c);
  let err: unknown;
  try {
    parseCatalog(c);
  } catch (e) {
    err = e;
  }
  expect(err).toBeInstanceOf(CatalogError);
  expect((err as CatalogError).path).toBe(path);
  expect((err as CatalogError).message).toMatch(/^Song data is invalid at /);
}

describe('parseCatalog', () => {
  it('accepts the music page’s bundled catalog.json unchanged', () => {
    const parsed = parseCatalog(musicCatalog);
    expect(parsed).toEqual(musicCatalog);
    expect(countSongs(parsed)).toBeGreaterThan(0);
  });

  it('accepts a manual song and returns a clean copy', () => {
    const c = base();
    (c.categories[0].songs[1] as unknown as Record<string, unknown>).extra = 'dropped';
    const parsed = parseCatalog(c);
    expect(parsed.categories[0].songs[1]).toEqual(manual);
    expect(parseSong(manual, 'song')).toEqual(manual);
  });

  it('rejects what the music page or the script would reject', () => {
    const song = 'catalog.categories[0].songs[0]';
    rejects((c) => (c.version = 2), 'catalog.version');
    rejects((c) => delete c.generatedAt, 'catalog.generatedAt');
    rejects((c) => (c.categories = {}), 'catalog.categories');
    rejects((c) => (c.categories[0].id = 'has space'), 'catalog.categories[0].id');
    rejects((c) => (c.categories[0].id = ''), 'catalog.categories[0].id');
    rejects((c) => c.categories.push({ ...c.categories[0], songs: [] }), 'catalog.categories[1].id');
    rejects((c) => (c.categories[0].title = '  '), 'catalog.categories[0].title');
    rejects((c) => (c.categories[0].playlistId = null), 'catalog.categories[0].playlistId');
    rejects((c) => (c.categories[0].songs[0].videoId = 'short'), `${song}.videoId`);
    rejects((c) => (c.categories[0].songs[0].name = ''), `${song}.name`);
    rejects((c) => (c.categories[0].songs[0].artist = undefined), `${song}.artist`);
    rejects((c) => (c.categories[0].songs[0].duration = 0), `${song}.duration`);
    rejects((c) => (c.categories[0].songs[0].source = 'guess'), `${song}.source`);
    rejects((c) => (c.categories[0].songs[0].heatmap[1] = 1.5), `${song}.heatmap[1]`);
    rejects((c) => (c.categories[0].songs[0].source = 'fallback'), `${song}.heatmap`);
    rejects((c) => (c.categories[0].songs[1].heatmap = [0.5]), 'catalog.categories[0].songs[1].heatmap');
    rejects((c) => (c.categories[0].songs[0].segments = []), `${song}.segments`);
    rejects((c) => (c.categories[0].songs[0].segments[1].rank = 3), `${song}.segments[1].rank`);
    rejects((c) => (c.categories[0].songs[0].segments[0].start = 1.5), `${song}.segments[0].start`);
    rejects((c) => (c.categories[0].songs[0].segments[0].start = -1), `${song}.segments[0].start`);
    rejects((c) => (c.categories[0].songs[0].segments[0].end = 38), `${song}.segments[0].end`);
    rejects((c) => (c.categories[0].songs[0].segments[0].end = 266), `${song}.segments[0].end`);
    rejects((c) => (c.categories[0].songs[0].segments[0].score = 2), `${song}.segments[0].score`);
    rejects((c) => (c.categories[0].songs[0].segments[0].edited = 'yes'), `${song}.segments[0].edited`);
  });

  it('locates errors for "jump to it"', () => {
    expect(locate('catalog.categories[2].songs[5].segments[0].end')).toEqual({ category: 2, song: 5, segment: 0 });
    expect(locate('catalog.categories[1].title')).toEqual({ category: 1 });
    expect(locate('catalog.version')).toEqual({});
  });
});
