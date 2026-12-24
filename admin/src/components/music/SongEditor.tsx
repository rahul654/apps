import { useMemo, useRef, useState } from 'react';
import { CatalogError, parseSong } from '../../lib/catalog';
import { defaultClip, setSegments, type SegmentInput } from '../../lib/edit';
import { formatTime, parseTime } from '../../lib/format';
import { HoldButton } from '../../lib/motion/motion';
import type { Song, SongSource } from '../../types';
import { Icon } from '../Icon';
import { Modal } from '../Modal';
import { useYouTube } from '../useYouTube';
import { ReplayGraph } from './ReplayGraph';

type Row = {
  key: number;
  start: string;
  end: string;
  /** null = new clip: 0, or 1 when it's the only clip. */
  score: number | null;
  edited?: boolean;
};

const SOURCE_LABEL: Record<SongSource, string> = {
  heatmap: 'heatmap (from YouTube’s replay data)',
  fallback: 'fallback (one guessed clip)',
  manual: 'manual (set by hand)',
};

/** "Song data is invalid at song.segments[1].end: …" → "Clip 2 end: …". */
function friendly(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const msg = err.message.replace(/^Song data is invalid at /, '');
  const seg = /(?:^|\.)segments\[(\d+)\]\.(\w+): (.*)$/.exec(msg);
  if (seg) return `Clip ${Number(seg[1]) + 1} ${seg[2]}: ${seg[3]}`;
  const field = /(?:^|\.)(\w+(?:\[\d+\])?): (.*)$/.exec(msg);
  return field ? `${field[1]}: ${field[2]}` : msg;
}

let nextKey = 1;

/** Name, artist, source and clips of one song, with a preview player. Changes apply on "Apply". */
export function SongEditor({ song, initialError, onApply, onClose }: { song: Song; initialError?: string; onApply: (song: Song) => void; onClose: () => void }) {
  const [name, setName] = useState(song.name);
  const [artist, setArtist] = useState(song.artist);
  const [source, setSource] = useState<SongSource>(song.source);
  const [rows, setRows] = useState<Row[]>(() =>
    song.segments.map((s) => ({ key: nextKey++, start: formatTime(s.start), end: formatTime(s.end), score: s.score, edited: s.edited })),
  );
  const [error, setError] = useState<string | null>(initialError ? friendly(new Error(initialError.replace(/catalog\.categories\[\d+\]\.songs\[\d+\]/, 'song'))) : null);
  const hostRef = useRef<HTMLDivElement>(null);
  const player = useYouTube(hostRef, song.videoId);
  const ready = player.status.phase === 'ready';
  const duration = song.duration;

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch, edited: true } : r)));

  const moveRow = (i: number, delta: number) =>
    setRows((rs) => {
      const j = i + delta;
      if (j < 0 || j >= rs.length) return rs;
      const out = rs.slice();
      [out[i], out[j]] = [{ ...out[j], edited: true }, { ...out[i], edited: true }];
      return out;
    });

  const addRow = () => {
    const t = player.currentTime();
    let clip = defaultClip(duration);
    if (t !== null && t > 0) {
      const start = Math.min(Math.floor(t), Math.max(0, Math.floor(duration) - 1));
      clip = { start, end: Math.min(start + 30, Math.floor(duration)) };
    }
    setRows((rs) => [...rs, { key: nextKey++, start: formatTime(clip.start), end: formatTime(clip.end), score: null, edited: true }]);
  };

  const parsedClips = useMemo(
    () =>
      rows
        .map((r) => ({ start: parseTime(r.start), end: parseTime(r.end) }))
        .filter((c): c is { start: number; end: number } => c.start !== null && c.end !== null),
    [rows],
  );

  const playRow = (r: Row) => {
    const start = parseTime(r.start);
    const end = parseTime(r.end);
    if (start === null || end === null || end <= start) {
      setError('Fix the clip’s start and end first (m:ss or seconds, end after start).');
      return;
    }
    setError(null);
    player.playClip(start, end);
  };

  const setNow = (r: Row, which: 'start' | 'end') => {
    const t = player.currentTime();
    if (t === null) return;
    const sec = which === 'start' ? Math.floor(t) : Math.min(Math.round(t), Math.floor(duration));
    update(r.key, { [which]: formatTime(sec) });
  };

  const apply = () => {
    const inputs: SegmentInput[] = [];
    for (const [i, r] of rows.entries()) {
      const start = parseTime(r.start);
      const end = parseTime(r.end);
      if (start === null) return setError(`Clip ${i + 1} start: “${r.start}” isn’t a time (use m:ss or seconds).`);
      if (end === null) return setError(`Clip ${i + 1} end: “${r.end}” isn’t a time (use m:ss or seconds).`);
      const seg: SegmentInput = { start, end, score: r.score ?? (rows.length === 1 ? 1 : 0) };
      if (r.edited !== undefined) seg.edited = r.edited;
      inputs.push(seg);
    }
    try {
      const next = setSegments({ ...song, name: name.trim(), artist: artist.trim(), source, heatmap: source === 'heatmap' ? song.heatmap : [] }, inputs);
      onApply(parseSong(next, 'song'));
    } catch (err) {
      setError(err instanceof CatalogError ? friendly(err) : err instanceof Error ? err.message : String(err));
    }
  };

  const showGraph = source === 'heatmap' && song.heatmap.length > 0;

  return (
    <Modal title={`Edit ${song.name}`} onClose={onClose} size="lg" initialFocus="#song-name">
      <div className="dialog-head">
        <h2 className="ellipsis">Edit {song.name}</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="dialog-body stack">
        {error && (
          <div className="banner error" role="alert">
            <Icon name="alert" />
            <span className="grow break">{error}</span>
          </div>
        )}
        <div className="editor-top">
          <div className="video-box">
            <div ref={hostRef} className="video-host" />
            {player.status.phase === 'loading' && <div className="video-msg">Loading the video…</div>}
            {player.status.phase === 'error' && <div className="video-msg">{player.status.message}</div>}
          </div>
          <div className="stack">
            <label className="field">
              Name
              <input id="song-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="field">
              Artist
              <input className="input" value={artist} onChange={(e) => setArtist(e.target.value)} />
            </label>
            <label className="field">
              Source
              <select className="input" value={source} onChange={(e) => setSource(e.target.value as SongSource)}>
                {(Object.keys(SOURCE_LABEL) as SongSource[]).map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            {source !== 'heatmap' && song.heatmap.length > 0 && <p className="tiny warn-text">Its replay data is removed with this source.</p>}
          </div>
        </div>
        <dl className="facts small">
          <div>
            <dt>YouTube title</dt>
            <dd className="break">{song.title || '—'}</dd>
          </div>
          <div>
            <dt>Duration</dt>
            <dd className="mono">{formatTime(duration)}</dd>
          </div>
          <div>
            <dt>Video id</dt>
            <dd className="mono">{song.videoId}</dd>
          </div>
        </dl>
        {showGraph && <ReplayGraph heatmap={song.heatmap} duration={duration} clips={parsedClips} />}
        <div className="row between">
          <h3>Clips</h3>
          <button type="button" className="btn small" onClick={addRow}>
            <Icon name="plus" />
            Add clip
          </button>
        </div>
        <p className="tiny muted">Clip 1 is the hook. Times as m:ss or seconds; the end is where the clip stops.</p>
        <ol className="seg-list">
          {rows.map((r, i) => (
            <li key={r.key} className="seg-row">
              <span className="seg-rank" aria-hidden="true">
                {i + 1}
              </span>
              <label className="seg-field">
                <span className="tiny muted">Start</span>
                <input className="input mono" inputMode="numeric" aria-label={`Clip ${i + 1} start`} value={r.start} onChange={(e) => update(r.key, { start: e.target.value })} />
              </label>
              <label className="seg-field">
                <span className="tiny muted">End</span>
                <input className="input mono" inputMode="numeric" aria-label={`Clip ${i + 1} end`} value={r.end} onChange={(e) => update(r.key, { end: e.target.value })} />
              </label>
              <span className="seg-actions row wrap">
                <button type="button" className="btn small" disabled={!ready} onClick={() => playRow(r)} aria-label={`Play clip ${i + 1}`}>
                  <Icon name="play" />
                  Play clip
                </button>
                <button type="button" className="btn small" disabled={!ready} onClick={() => setNow(r, 'start')} aria-label={`Set clip ${i + 1} start to now`}>
                  Set start = now
                </button>
                <button type="button" className="btn small" disabled={!ready} onClick={() => setNow(r, 'end')} aria-label={`Set clip ${i + 1} end to now`}>
                  Set end = now
                </button>
                <button type="button" className="btn small icon" disabled={i === 0} onClick={() => moveRow(i, -1)} aria-label={`Move clip ${i + 1} up`}>
                  <Icon name="up" />
                </button>
                <button type="button" className="btn small icon" disabled={i === rows.length - 1} onClick={() => moveRow(i, 1)} aria-label={`Move clip ${i + 1} down`}>
                  <Icon name="down" />
                </button>
                <HoldButton
                  className="btn small icon danger-ghost"
                  disabled={rows.length <= 1}
                  hint="Hold to delete"
                  onConfirm={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                  aria-label={`Delete clip ${i + 1}`}
                >
                  <Icon name="trash" />
                </HoldButton>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="dialog-foot row end">
        <button type="button" className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn primary" onClick={apply}>
          Apply
        </button>
      </div>
    </Modal>
  );
}
