/**
 * Data contract for the song list. The page loads it from the apps-admin Apps Script (edited on the
 * admin page, see admin/apps-script/PROTOCOL.md) and falls back to src/data/catalog.json, which
 * scripts/extract-segments.mjs writes. Both use exactly this shape.
 */

/** One most-replayed stretch of a song ("an up"). Times are whole seconds from the start of the video. */
export interface Segment {
  /** 1 = most replayed. Ranks are 1..n with no gaps; `segments` is sorted by rank. */
  rank: number;
  start: number;
  /** Exclusive end; always > start and <= the song's duration. */
  end: number;
  /** Peak replay intensity of this stretch, 0..1 (1 = the song's most-replayed point after the intro). */
  score: number;
  /** Set by hand when someone fixed the clip; re-running the script keeps edited segments as they are. */
  edited?: boolean;
}

export interface Song {
  /** YouTube video id (11 chars). */
  videoId: string;
  /** Raw YouTube title, kept for reference. */
  title: string;
  /** Short display name, e.g. "Aaoge Tum Kabhi". Hand-editable; the script keeps an existing one. */
  name: string;
  /** Artist / film line under the name, e.g. "The Local Train". May be ''. Hand-editable. */
  artist: string;
  /** Seconds. */
  duration: number;
  /**
   * Where the clips come from: 'heatmap' = YouTube's "Most replayed" data; 'fallback' = no data, one
   * guessed clip; 'manual' = clips set by hand on the admin page (no replay data).
   */
  source: 'heatmap' | 'fallback' | 'manual';
  /** YouTube's "Most replayed" curve, evenly spaced over the song, values 0..1 rounded to 2 decimals. Empty for 'fallback' and 'manual'. */
  heatmap: number[];
  /** Sorted by rank. Never empty. The script writes 1–3; segments marked `edited` are always kept, so there can be more. */
  segments: Segment[];
}

export interface Category {
  /** URL-safe id used in routes: #/c/<id>. */
  id: string;
  title: string;
  /** Source YouTube playlist. */
  playlistId: string;
  songs: Song[];
}

export interface Catalog {
  version: 1;
  /** YYYY-MM-DD of the last script run ('stub' for the placeholder file). */
  generatedAt: string;
  categories: Category[];
}

/** One category as the script's `musicIndex` lists it: no songs, only how many there are. */
export interface IndexCategory {
  id: string;
  title: string;
  playlistId: string;
  /** All songs of the category, not only the loaded ones. */
  count: number;
}

/** The script's `musicIndex` reply: what the song list holds, without the songs. */
export interface MusicIndex {
  /** The admin page's save counter; 0 before the first save. */
  revision: number;
  /** ISO time of the admin's last save. */
  updatedAt: string | null;
  /** The catalog's `generatedAt`. */
  generatedAt: string | null;
  categories: IndexCategory[];
}

/** The script's `musicPage` reply: `songs` = the category's songs `offset..offset+limit`. */
export interface MusicPage {
  /** The revision the page was cut from (the current one, even if the request named an older one). */
  revision: number;
  category: string;
  offset: number;
  /** All songs of the category in that revision. */
  total: number;
  songs: Song[];
}
