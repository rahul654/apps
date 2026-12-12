import { memo } from 'react';
import { formatClip, formatTime, type Clip } from '../lib/playback';
import type { Scope } from '../store/library';
import { playFrom, togglePlay } from '../store/player';
import type { Segment } from '../types';
import { FullSongSwitch } from './FullSongSwitch';
import { PauseIcon, PlayIcon, StarIcon } from './Icons';
import { ReplayGraph } from './ReplayGraph';

export interface SongCardProps {
  scope: Scope;
  index: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isFull: boolean;
  /** The clip being played, when this is the current song. */
  activeClip: Clip | null;
  /** Why the player can't play this song, if it refused it. */
  unavailable: string | null;
}

function chipActive(seg: Segment, clip: Clip | null): boolean {
  return !!clip && seg.start >= clip.start && seg.end <= clip.end;
}

export const SongCard = memo(function SongCard({ scope, index, isCurrent, isPlaying, isFull, activeClip, unavailable }: SongCardProps) {
  const { song } = scope.items[index];
  const label = isCurrent && isPlaying ? `Pause ${song.name}` : `Play ${song.name}`;
  const partial = activeClip && !(activeClip.start === 0 && activeClip.end === song.duration) ? activeClip : null;
  return (
    <li className={`song${isCurrent ? ' current' : ''}${isPlaying ? ' playing' : ''}${unavailable ? ' unavailable' : ''}`} aria-current={isCurrent ? 'true' : undefined}>
      <div className="thumb-wrap">
        <img className="thumb" src={`https://i.ytimg.com/vi/${song.videoId}/mqdefault.jpg`} alt="" loading="lazy" width={320} height={180} />
        <button type="button" className="thumb-play" aria-label={label} disabled={!!unavailable} onClick={() => (isCurrent ? togglePlay() : playFrom(scope, index))}>
          <span className="thumb-play-icon">{isCurrent && isPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}</span>
        </button>
        <span className="thumb-duration">{formatTime(song.duration)}</span>
      </div>
      <div className="song-body">
        <div className="song-head">
          <div className="grow">
            <h3 className="song-name">{song.name}</h3>
            {song.artist && <p className="song-artist">{song.artist}</p>}
          </div>
          {isCurrent && (
            <span className={`now-badge${isPlaying ? ' on' : ''}`}>
              <span className="eq" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              {isPlaying ? 'Playing' : 'Paused'}
            </span>
          )}
        </div>
        {unavailable ? (
          <p className="song-note warn">Can’t play here: {unavailable}. Skipped.</p>
        ) : song.source === 'fallback' ? (
          <p className="song-note">No replay data — guessed clip</p>
        ) : song.source === 'manual' ? (
          <p className="song-note">Clips chosen by hand</p>
        ) : (
          <ReplayGraph song={song} showPlayhead={isCurrent} />
        )}
        <div className="song-foot">
          <ul className="chips" aria-label={`Clips of ${song.name}`}>
            {song.segments.map((seg) => (
              <li key={seg.rank}>
                <button
                  type="button"
                  className={`chip${seg.rank === 1 ? ' top' : ''}${isCurrent && chipActive(seg, partial) ? ' active' : ''}`}
                  disabled={!!unavailable}
                  aria-label={`Play ${song.name} from ${formatTime(seg.start)} to ${formatTime(seg.end)}${seg.rank === 1 ? ', most replayed' : ''}`}
                  onClick={() => playFrom(scope, index, seg)}
                >
                  {seg.rank === 1 && <StarIcon size={12} />}
                  {formatClip(seg)}
                </button>
              </li>
            ))}
          </ul>
          <FullSongSwitch videoId={song.videoId} name={song.name} on={isFull} />
        </div>
      </div>
    </li>
  );
});
