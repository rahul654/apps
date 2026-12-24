/**
 * The music catalog, exactly as music/src/types.ts plus `source: 'manual'` (see
 * apps-script/PROTOCOL.md "Catalog format"). Copied, not imported: apps never import each other.
 */

/** One clip of a song. Times are whole seconds from the start of the video. */
export interface Segment {
  /** 1..n in array order, no gaps. */
  rank: number;
  start: number;
  /** Exclusive end; > start and <= the song's duration. */
  end: number;
  /** Replay intensity 0..1. */
  score: number;
  /** Set by hand; the extract script keeps edited segments as they are. */
  edited?: boolean;
}

/** 'heatmap' = from YouTube's "Most replayed" data; 'fallback' = one guessed clip; 'manual' = clips set on the admin page. */
export type SongSource = 'heatmap' | 'fallback' | 'manual';

export interface Song {
  /** YouTube video id (11 chars). */
  videoId: string;
  /** Raw YouTube title. */
  title: string;
  name: string;
  /** May be ''. */
  artist: string;
  /** Seconds. */
  duration: number;
  source: SongSource;
  /** Values 0..1; empty for 'fallback' and 'manual'. */
  heatmap: number[];
  /** Never empty, sorted by rank. */
  segments: Segment[];
}

export interface Category {
  /** URL-safe: [A-Za-z0-9_-]+ */
  id: string;
  title: string;
  /** Source YouTube playlist; may be ''. */
  playlistId: string;
  songs: Song[];
}

export interface Catalog {
  version: 1;
  /** YYYY-MM-DD of the last save or script run. */
  generatedAt: string;
  categories: Category[];
}
