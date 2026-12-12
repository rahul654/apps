import { describe, expect, it } from 'vitest';
import type { Catalog, Song } from '../types';
import { parseCatalog } from './catalog';
import {
  addCategory,
  addSong,
  defaultClip,
  deleteCategory,
  deleteSong,
  EditError,
  emptyCatalog,
  findVideo,
  moveCategory,
  moveSong,
  moveSongToCategory,
  newManualSong,
  rankSegments,
  renameCategory,
  setPlaylistId,
  setSegments,
  slugify,
  uniqueId,
  updateSong,
} from './edit';
import { formatTime, guessNameArtist, parseTime, today } from './format';

function song(videoId: string, name = videoId): Song {
  return { videoId, title: name, name, artist: '', duration: 200, source: 'manual', heatmap: [], segments: [{ rank: 1, start: 60, end: 90, score: 1 }] };
}

function fixture(): Catalog {
  return {
    version: 1,
    generatedAt: '2026-12-01',
    categories: [
      { id: 'a', title: 'A', playlistId: '', songs: [song('aaaaaaaaaaa'), song('bbbbbbbbbbb'), song('ccccccccccc')] },
      { id: 'b', title: 'B', playlistId: 'PL1', songs: [song('ddddddddddd')] },
    ],
  };
}

const ids = (c: Catalog, cat: string) => c.categories.find((x) => x.id === cat)!.songs.map((s) => s.videoId[0]);

describe('slugify / uniqueId', () => {
  it('makes URL-safe ids', () => {
    expect(slugify('New Hindi Hits!')).toBe('new-hindi-hits');
    expect(slugify('  Café — Été 2026 ')).toBe('cafe-ete-2026');
    expect(slugify('हिंदी')).toBe('category');
    expect(slugify('x'.repeat(80))).toHaveLength(48);
  });
  it('adds -2, -3 … when taken (ignoring case)', () => {
    expect(uniqueId('pop', [])).toBe('pop');
    expect(uniqueId('pop', ['POP', 'pop-2'])).toBe('pop-3');
  });
});

describe('categories', () => {
  it('adds with a unique slug and keeps the catalog valid', () => {
    const { catalog, id } = addCategory(fixture(), ' A ');
    expect(id).toBe('a-2');
    expect(catalog.categories.at(-1)).toEqual({ id: 'a-2', title: 'A', playlistId: '', songs: [] });
    expect(() => parseCatalog(catalog)).not.toThrow();
    expect(() => addCategory(fixture(), '   ')).toThrow(EditError);
  });
  it('renames, sets the playlist, deletes and reorders without mutating', () => {
    const c = fixture();
    const before = JSON.stringify(c);
    expect(renameCategory(c, 'a', 'Alpha').categories[0].title).toBe('Alpha');
    expect(setPlaylistId(c, 'a', ' PL9 ').categories[0].playlistId).toBe('PL9');
    expect(deleteCategory(c, 'a').categories.map((x) => x.id)).toEqual(['b']);
    expect(moveCategory(c, 'b', -1).categories.map((x) => x.id)).toEqual(['b', 'a']);
    expect(moveCategory(c, 'b', 1).categories.map((x) => x.id)).toEqual(['a', 'b']);
    expect(JSON.stringify(c)).toBe(before);
    expect(() => renameCategory(c, 'zzz', 'x')).toThrow(EditError);
  });
});

describe('songs', () => {
  it('adds, refusing duplicates in the same category', () => {
    const c = addSong(fixture(), 'b', song('aaaaaaaaaaa'));
    expect(ids(c, 'b')).toEqual(['d', 'a']);
    expect(() => addSong(c, 'b', song('aaaaaaaaaaa'))).toThrow(/already in “B”/);
    expect(findVideo(c, 'aaaaaaaaaaa').map((f) => f.categoryId)).toEqual(['a', 'b']);
  });
  it('reorders, moves between categories, updates and deletes', () => {
    const c = fixture();
    expect(ids(moveSong(c, 'a', 0, 1), 'a')).toEqual(['b', 'a', 'c']);
    expect(ids(moveSong(c, 'a', 0, -1), 'a')).toEqual(['a', 'b', 'c']);
    const moved = moveSongToCategory(c, 'a', 1, 'b');
    expect(ids(moved, 'a')).toEqual(['a', 'c']);
    expect(ids(moved, 'b')).toEqual(['d', 'b']);
    expect(() => moveSongToCategory(addSong(c, 'b', song('bbbbbbbbbbb')), 'a', 1, 'b')).toThrow(EditError);
    expect(updateSong(c, 'a', 2, { ...song('ccccccccccc'), name: 'Renamed' }).categories[0].songs[2].name).toBe('Renamed');
    expect(ids(deleteSong(c, 'a', 0), 'a')).toEqual(['b', 'c']);
    expect(() => deleteSong(c, 'a', 9)).toThrow(EditError);
  });
});

describe('segments', () => {
  it('re-ranks 1..n in the given order and keeps edited flags', () => {
    expect(rankSegments([{ start: 10, end: 20, score: 0.5, edited: true }, { start: 0, end: 5, score: 1 }])).toEqual([
      { rank: 1, start: 10, end: 20, score: 0.5, edited: true },
      { rank: 2, start: 0, end: 5, score: 1 },
    ]);
    expect(() => setSegments(song('aaaaaaaaaaa'), [])).toThrow(EditError);
  });
  it('gives new songs one 30 s clip at 30% of the song', () => {
    expect(defaultClip(200)).toEqual({ start: 60, end: 90 });
    expect(defaultClip(40)).toEqual({ start: 12, end: 40 });
    expect(defaultClip(1)).toEqual({ start: 0, end: 1 });
    const s = newManualSong({ videoId: 'eeeeeeeeeee', title: 'T', name: ' N ', artist: ' A ', duration: 245.4 });
    expect(s).toEqual({
      videoId: 'eeeeeeeeeee',
      title: 'T',
      name: 'N',
      artist: 'A',
      duration: 245,
      source: 'manual',
      heatmap: [],
      segments: [{ rank: 1, start: 73, end: 103, score: 1, edited: true }],
    });
    expect(() => parseCatalog({ ...emptyCatalog('2026-12-10'), categories: [{ id: 'x', title: 'X', playlistId: '', songs: [s] }] })).not.toThrow();
  });
});

describe('format', () => {
  it('formats and parses times', () => {
    expect(formatTime(83)).toBe('1:23');
    expect(formatTime(5)).toBe('0:05');
    expect(formatTime(3723)).toBe('1:02:03');
    expect(parseTime('1:23')).toBe(83);
    expect(parseTime(' 83 ')).toBe(83);
    expect(parseTime('0:05')).toBe(5);
    expect(parseTime('1:02:03')).toBe(3723);
    expect(parseTime('1:60')).toBeNull();
    expect(parseTime('1.5')).toBeNull();
    expect(parseTime('')).toBeNull();
    expect(parseTime('abc')).toBeNull();
  });
  it('dates as YYYY-MM-DD', () => {
    expect(today(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
  it('guesses name and artist from YouTube titles', () => {
    expect(guessNameArtist('The Local Train - Aaoge Tum Kabhi (Official Video)')).toEqual({ name: 'Aaoge Tum Kabhi', artist: 'The Local Train' });
    expect(guessNameArtist('Full Video: Kesariya | Brahmastra | Arijit Singh', 'Sony Music India')).toEqual({ name: 'Kesariya', artist: 'Arijit Singh' });
    expect(guessNameArtist('Heat Waves [Official Audio]', 'Glass Animals - Topic')).toEqual({ name: 'Heat Waves', artist: 'Glass Animals' });
    expect(guessNameArtist('Song (feat. Someone)', 'Chan')).toEqual({ name: 'Song (feat. Someone)', artist: 'Chan' });
    expect(guessNameArtist('', '')).toEqual({ name: 'Untitled', artist: '' });
  });
});
