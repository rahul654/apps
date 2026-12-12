import { useEffect, useMemo, useRef, useState } from 'react';
import { deleteSong, moveSong, moveSongToCategory } from '../../lib/edit';
import { formatTime } from '../../lib/format';
import { thumbnailUrl } from '../../lib/youtubeId';
import type { Catalog, Category, Song } from '../../types';
import { ConfirmDialog } from '../ConfirmDialog';
import { Icon } from '../Icon';

/** Songs shown per "page"; the whole list is still loaded and saved at once. */
export const SONG_PAGE = 30;

/** Ask the list to show and focus one song (e.g. the one a save error points at). `nonce` makes a repeat count. */
export type SongReveal = { categoryId: string; index: number; nonce: number };

function matches(song: Song, words: string[]): boolean {
  const hay = `${song.name} ${song.artist}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

function wordsOf(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/** The shown count that includes position `pos` (0-based), in whole pages. */
function pagesFor(pos: number): number {
  return Math.ceil((pos + 1) / SONG_PAGE) * SONG_PAGE;
}

const rowId = (categoryId: string, index: number) => `song-${categoryId}-${index}`;

function focusSoon(id: string) {
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    el.focus();
    el.scrollIntoView?.({ block: 'nearest' });
  });
}

/**
 * The songs of one category: search, reorder, move, delete, edit. Shows SONG_PAGE songs at a time
 * ("Load more"); search looks through every song of the category and pages its results too.
 * Rows become cards on narrow screens.
 */
export function SongList({
  category,
  categories,
  run,
  onEdit,
  onAdd,
  reveal,
}: {
  category: Category;
  categories: readonly Category[];
  run: (fn: (c: Catalog) => Catalog) => boolean;
  onEdit: (index: number) => void;
  onAdd: () => void;
  reveal?: SongReveal | null;
}) {
  const id = category.id;
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(SONG_PAGE);
  const [toDelete, setToDelete] = useState<number | null>(null);
  const [handled, setHandled] = useState<number | null>(null);
  const focusAfter = useRef<string | null>(null);

  // A reveal request, applied during render so the row exists in the same commit as (say) the
  // song editor opening: its focus-return then lands on the row's Edit button.
  if (reveal && reveal.categoryId === id && reveal.nonce !== handled && category.songs[reveal.index]) {
    setHandled(reveal.nonce);
    const song = category.songs[reveal.index];
    const words = wordsOf(query);
    let pos = reveal.index;
    if (words.length > 0) {
      if (matches(song, words)) pos = category.songs.slice(0, reveal.index).filter((s) => matches(s, words)).length;
      else setQuery('');
    }
    if (pos >= shown) setShown(pagesFor(pos));
    focusAfter.current = `${rowId(id, reveal.index)}-edit`;
  }

  useEffect(() => {
    const target = focusAfter.current;
    if (!target) return;
    focusAfter.current = null;
    const el = document.getElementById(target);
    el?.focus();
    el?.scrollIntoView?.({ block: 'center' });
  });

  const words = useMemo(() => wordsOf(query), [query]);
  const filtering = words.length > 0;
  const rows = useMemo(
    () => category.songs.map((song, index) => ({ song, index })).filter((r) => !filtering || matches(r.song, words)),
    [category.songs, filtering, words],
  );
  const visible = rows.slice(0, shown);
  const others = categories.filter((c) => c.id !== id);

  const loadMore = () => {
    const first = visible.length;
    setShown((n) => n + SONG_PAGE);
    if (rows[first]) focusSoon(`${rowId(id, rows[first].index)}-edit`);
  };

  const move = (index: number, delta: -1 | 1) => {
    if (!run((c) => moveSong(c, id, index, delta))) return;
    const to = index + delta;
    // Moving across the page boundary keeps the song in view.
    if (to >= shown) setShown(to + 1);
    const atEdge = delta < 0 ? to === 0 : to === category.songs.length - 1;
    focusSoon(`${rowId(id, to)}-${(delta < 0) !== atEdge ? 'up' : 'down'}`);
  };

  return (
    <div className="card song-card">
      <div className="row wrap between song-head">
        <h2>
          Songs <span className="count-pill">{category.songs.length}</span>
        </h2>
        <div className="row grow-mobile">
          <label className="sr-only" htmlFor="song-search">
            Search songs by name or artist
          </label>
          <span className="search-wrap">
            <Icon name="search" size={18} />
            <input
              id="song-search"
              type="search"
              className="input"
              placeholder="Search name or artist"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShown(SONG_PAGE);
              }}
            />
          </span>
          <button type="button" className="btn primary" onClick={onAdd} aria-label="Add song">
            <Icon name="plus" />
            <span className="btn-label">Add song</span>
          </button>
        </div>
      </div>
      {filtering && (
        <p className="tiny muted" role="status">
          {rows.length === 1 ? '1 match' : `${rows.length} matches`}. Clear the search to reorder songs.
        </p>
      )}
      {rows.length === 0 ? (
        <p className="muted empty">{category.songs.length === 0 ? 'No songs in this category yet.' : 'No songs match.'}</p>
      ) : (
        <ul className="song-list">
          {visible.map(({ song, index }) => {
            const rid = rowId(id, index);
            return (
              <li key={`${song.videoId}-${index}`} className="song-row">
                <img className="thumb" src={thumbnailUrl(song.videoId)} alt="" width={88} height={56} loading="lazy" />
                <div className="song-main">
                  <div className="song-name ellipsis">{song.name}</div>
                  <div className="small muted ellipsis">{song.artist || '—'}</div>
                  <div className="row wrap song-meta">
                    <span className={`badge src-${song.source}`}>{song.source}</span>
                    <ul className="chips" aria-label="Clips">
                      {song.segments.map((s) => (
                        <li key={s.rank} className={`chip${s.edited ? ' edited' : ''}`} title={s.edited ? 'Set by hand' : undefined}>
                          {formatTime(s.start)}–{formatTime(s.end)}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="song-actions">
                  <button type="button" id={`${rid}-edit`} className="btn small" onClick={() => onEdit(index)} aria-label={`Edit ${song.name}`}>
                    <Icon name="pencil" />
                    Edit
                  </button>
                  <button
                    type="button"
                    id={`${rid}-up`}
                    className="btn small icon ghost"
                    aria-label={`Move ${song.name} up`}
                    disabled={filtering || index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <Icon name="up" />
                  </button>
                  <button
                    type="button"
                    id={`${rid}-down`}
                    className="btn small icon ghost"
                    aria-label={`Move ${song.name} down`}
                    disabled={filtering || index === category.songs.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <Icon name="down" />
                  </button>
                  {others.length > 0 && (
                    <select
                      className="input small move-select"
                      aria-label={`Move ${song.name} to another category`}
                      value=""
                      onChange={(e) => {
                        const to = e.target.value;
                        if (to) run((c) => moveSongToCategory(c, id, index, to));
                      }}
                    >
                      <option value="">Move to…</option>
                      {others.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.title || o.id}
                        </option>
                      ))}
                    </select>
                  )}
                  <button type="button" className="btn small icon danger-ghost" aria-label={`Delete ${song.name}`} onClick={() => setToDelete(index)}>
                    <Icon name="trash" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > visible.length && (
        <div className="list-foot">
          <button type="button" className="btn block" onClick={loadMore}>
            Load more ({visible.length} of {rows.length})
          </button>
        </div>
      )}
      {toDelete !== null && category.songs[toDelete] && (
        <ConfirmDialog
          title={`Delete “${category.songs[toDelete].name}”?`}
          body={`It’s removed from ${category.title || id}.`}
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            const index = toDelete;
            setToDelete(null);
            run((c) => deleteSong(c, id, index));
          }}
          onClose={() => setToDelete(null)}
        />
      )}
    </div>
  );
}
