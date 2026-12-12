import type { Scope } from '../store/library';
import { currentItem, errorText, usePlayer } from '../store/player';
import { SongCard } from './SongCard';

/** Cards for `scope.items[from..to)`; the whole scope becomes the queue when one of them plays. */
export function SongList({ scope, from = 0, to = scope.items.length }: { scope: Scope; from?: number; to?: number }) {
  const s = usePlayer();
  const current = currentItem(s);
  const playing = s.status === 'playing' || s.status === 'loading';
  if (to <= from) return <p className="empty">No songs in this category yet.</p>;
  const cards = [];
  for (let i = from; i < to; i++) {
    const item = scope.items[i];
    const isCurrent = !!current && current.categoryId === item.categoryId && current.song.videoId === item.song.videoId;
    cards.push(
      <SongCard
        key={`${item.categoryId}:${item.song.videoId}:${i}`}
        scope={scope}
        index={i}
        isCurrent={isCurrent}
        isPlaying={isCurrent && playing}
        isFull={s.fullSet.has(item.song.videoId)}
        activeClip={isCurrent ? s.clip : null}
        unavailable={errorText(item.song.videoId, s)}
      />,
    );
  }
  return <ul className="songs">{cards}</ul>;
}
