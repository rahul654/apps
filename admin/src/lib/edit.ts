/**
 * Pure editing steps on the working catalog. Each returns a new catalog (nothing is mutated);
 * steps that can't be done throw EditError with a message for the page.
 */
import type { Catalog, Category, Segment, Song } from '../types';

export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditError';
  }
}

export function emptyCatalog(generatedAt: string): Catalog {
  return { version: 1, generatedAt, categories: [] };
}

/** "New Hindi Hits!" → "new-hindi-hits"; never empty. */
export function slugify(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
  return slug || 'category';
}

/** `base`, else `base-2`, `base-3`, … (case-insensitive against `taken`). */
export function uniqueId(base: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((t) => t.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const id = `${base}-${n}`;
    if (!used.has(id.toLowerCase())) return id;
  }
}

function catIndex(c: Catalog, id: string): number {
  const i = c.categories.findIndex((x) => x.id === id);
  if (i < 0) throw new EditError('That category doesn’t exist any more.');
  return i;
}

function withCategory(c: Catalog, id: string, fn: (cat: Category) => Category): Catalog {
  const i = catIndex(c, id);
  const categories = c.categories.slice();
  categories[i] = fn(categories[i]);
  return { ...c, categories };
}

function move<T>(list: readonly T[], from: number, delta: number): T[] {
  const to = from + delta;
  if (from < 0 || from >= list.length || to < 0 || to >= list.length) return list.slice();
  const out = list.slice();
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  return out;
}

export function addCategory(c: Catalog, title: string): { catalog: Catalog; id: string } {
  const t = title.trim();
  if (!t) throw new EditError('Enter a category title.');
  const id = uniqueId(slugify(t), c.categories.map((x) => x.id));
  return { catalog: { ...c, categories: [...c.categories, { id, title: t, playlistId: '', songs: [] }] }, id };
}

export function renameCategory(c: Catalog, id: string, title: string): Catalog {
  return withCategory(c, id, (cat) => ({ ...cat, title }));
}

export function setPlaylistId(c: Catalog, id: string, playlistId: string): Catalog {
  return withCategory(c, id, (cat) => ({ ...cat, playlistId: playlistId.trim() }));
}

export function deleteCategory(c: Catalog, id: string): Catalog {
  const i = catIndex(c, id);
  return { ...c, categories: c.categories.filter((_, j) => j !== i) };
}

export function moveCategory(c: Catalog, id: string, delta: number): Catalog {
  return { ...c, categories: move(c.categories, catIndex(c, id), delta) };
}

/** Every place the video already appears. */
export function findVideo(c: Catalog, videoId: string): { categoryId: string; title: string; index: number }[] {
  const out: { categoryId: string; title: string; index: number }[] = [];
  for (const cat of c.categories) {
    cat.songs.forEach((s, index) => {
      if (s.videoId === videoId) out.push({ categoryId: cat.id, title: cat.title, index });
    });
  }
  return out;
}

export function addSong(c: Catalog, categoryId: string, song: Song): Catalog {
  return withCategory(c, categoryId, (cat) => {
    if (cat.songs.some((s) => s.videoId === song.videoId)) throw new EditError(`That video is already in “${cat.title}”.`);
    return { ...cat, songs: [...cat.songs, song] };
  });
}

function songAt(cat: Category, index: number): Song {
  const s = cat.songs[index];
  if (!s) throw new EditError('That song doesn’t exist any more.');
  return s;
}

export function updateSong(c: Catalog, categoryId: string, index: number, song: Song): Catalog {
  return withCategory(c, categoryId, (cat) => {
    songAt(cat, index);
    const songs = cat.songs.slice();
    songs[index] = song;
    return { ...cat, songs };
  });
}

export function deleteSong(c: Catalog, categoryId: string, index: number): Catalog {
  return withCategory(c, categoryId, (cat) => {
    songAt(cat, index);
    return { ...cat, songs: cat.songs.filter((_, j) => j !== index) };
  });
}

export function moveSong(c: Catalog, categoryId: string, index: number, delta: number): Catalog {
  return withCategory(c, categoryId, (cat) => ({ ...cat, songs: move(cat.songs, index, delta) }));
}

/** Moves a song to the end of another category; refused when the video is already there. */
export function moveSongToCategory(c: Catalog, fromId: string, index: number, toId: string): Catalog {
  if (fromId === toId) return c;
  const song = songAt(c.categories[catIndex(c, fromId)], index);
  const added = addSong(c, toId, song);
  return deleteSong(added, fromId, index);
}

export type SegmentInput = { start: number; end: number; score: number; edited?: boolean };

/** Segments in the given order, ranked 1..n. */
export function rankSegments(rows: readonly SegmentInput[]): Segment[] {
  return rows.map((r, i) => {
    const seg: Segment = { rank: i + 1, start: r.start, end: r.end, score: r.score };
    if (r.edited !== undefined) seg.edited = r.edited;
    return seg;
  });
}

export function setSegments(song: Song, rows: readonly SegmentInput[]): Song {
  if (rows.length === 0) throw new EditError('A song needs at least one clip.');
  return { ...song, segments: rankSegments(rows) };
}

/** The first clip of a new song: 30 s starting at 30% of the song (shorter songs: what fits). */
export function defaultClip(duration: number): { start: number; end: number } {
  const d = Math.floor(duration);
  if (d <= 1) return { start: 0, end: Math.max(1, d) };
  let start = Math.floor(d * 0.3);
  const end = Math.min(start + 30, d);
  if (start >= end) start = end - 1;
  return { start, end };
}

export function newManualSong(info: { videoId: string; title: string; name: string; artist: string; duration: number }): Song {
  const duration = Math.round(info.duration);
  const { start, end } = defaultClip(duration);
  return {
    videoId: info.videoId,
    title: info.title,
    name: info.name.trim(),
    artist: info.artist.trim(),
    duration,
    source: 'manual',
    heatmap: [],
    segments: [{ rank: 1, start, end, score: 1, edited: true }],
  };
}
