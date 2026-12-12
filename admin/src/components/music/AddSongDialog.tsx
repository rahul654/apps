import { useEffect, useRef, useState, type FormEvent } from 'react';
import { findVideo, newManualSong } from '../../lib/edit';
import { formatTime, guessNameArtist } from '../../lib/format';
import { isEmbedBlocked } from '../../lib/youtube';
import { parseYouTubeId } from '../../lib/youtubeId';
import type { Catalog, Category, Song } from '../../types';
import { Icon } from '../Icon';
import { Modal } from '../Modal';
import { useYouTube } from '../useYouTube';

/**
 * Paste a link → the video loads in YouTube's player (that's how we learn its length and title, and
 * that it may be embedded at all) → name/artist are prefilled → "Add song".
 */
export function AddSongDialog({
  catalog,
  category,
  onAdd,
  onClose,
}: {
  catalog: Catalog;
  category: Category;
  onAdd: (song: Song) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [videoId, setVideoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elsewhere, setElsewhere] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [artist, setArtist] = useState('');
  const prefilled = useRef<string | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const { status } = useYouTube(hostRef, videoId);

  useEffect(() => {
    if (status.phase !== 'ready' || !videoId || prefilled.current === videoId) return;
    prefilled.current = videoId;
    const guess = guessNameArtist(status.info.title, status.info.author);
    setName(guess.name);
    setArtist(guess.artist);
  }, [status, videoId]);

  const lookUp = (e: FormEvent) => {
    e.preventDefault();
    const id = parseYouTubeId(text);
    setError(null);
    setElsewhere([]);
    if (!id) {
      setVideoId(null);
      setError('Paste a YouTube link or an 11-character video id.');
      return;
    }
    const found = findVideo(catalog, id);
    if (found.some((f) => f.categoryId === category.id)) {
      setVideoId(null);
      setError(`That video is already in “${category.title}”.`);
      return;
    }
    setElsewhere([...new Set(found.map((f) => f.title || f.categoryId))]);
    if (id !== videoId) {
      prefilled.current = null;
      setName('');
      setArtist('');
    }
    setVideoId(id);
  };

  const ready = status.phase === 'ready' && videoId !== null;
  const add = () => {
    if (!ready || !videoId || !name.trim()) return;
    onAdd(newManualSong({ videoId, title: status.info.title, name, artist, duration: status.info.duration }));
  };

  return (
    <Modal title={`Add a song to ${category.title}`} onClose={onClose} size="lg" initialFocus="#add-song-url">
      <div className="dialog-head">
        <h2>Add a song to {category.title || category.id}</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="dialog-body stack">
        <form className="row wrap" onSubmit={lookUp}>
          <label className="sr-only" htmlFor="add-song-url">
            YouTube link or video id
          </label>
          <input
            id="add-song-url"
            className="input grow"
            placeholder="https://www.youtube.com/watch?v=… or video id"
            value={text}
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="btn" disabled={!text.trim()}>
            Load video
          </button>
        </form>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {elsewhere.length > 0 && videoId && <p className="notice warn-text">Also in: {elsewhere.join(', ')}. You can still add it here.</p>}
        {videoId && (
          <>
            <div className="video-box">
              <div ref={hostRef} className="video-host" />
              {status.phase === 'loading' && <div className="video-msg">Loading the video…</div>}
              {status.phase === 'error' && <div className="video-msg">{status.message}</div>}
            </div>
            {status.phase === 'error' && (
              <p className="error-text" role="alert">
                {status.code !== undefined && isEmbedBlocked(status.code)
                  ? 'Embedding is blocked for this video, so the music page can’t play it. It can’t be added.'
                  : `${status.message} It can’t be added.`}
              </p>
            )}
            {ready && (
              <div className="stack">
                <p className="small muted break">
                  {status.info.title || 'Untitled'} · {formatTime(status.info.duration)}
                </p>
                <div className="two-col">
                  <label className="field">
                    Name
                    <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                  <label className="field">
                    Artist
                    <input className="input" value={artist} onChange={(e) => setArtist(e.target.value)} />
                  </label>
                </div>
                <p className="tiny muted">It starts with one 30-second clip at 30% of the song; adjust it with Edit afterwards.</p>
              </div>
            )}
          </>
        )}
      </div>
      <div className="dialog-foot row end">
        <button type="button" className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn primary" disabled={!ready || !name.trim()} onClick={add}>
          Add song
        </button>
      </div>
    </Modal>
  );
}
