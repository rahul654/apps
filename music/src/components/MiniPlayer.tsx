import { useEffect, useState, type RefObject } from 'react';
import { canGoNext, currentItem, next, togglePlay, usePlayer } from '../store/player';
import { ChevronUpIcon, NextClipIcon, PauseIcon, PlayIcon } from './Icons';
import { ClipProgress } from './PlayerPanel';

/** Below this width the player sits above the list instead of beside it. */
const NARROW = '(max-width: 1023.98px)';

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(NARROW).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(NARROW);
    const update = () => setNarrow(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return narrow;
}

/** False once `target` has scrolled out of the viewport (true where IntersectionObserver is missing). */
function useOnScreen(target: RefObject<HTMLElement | null>, enabled: boolean): boolean {
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const el = target.current;
    if (!enabled || !el || typeof IntersectionObserver !== 'function') {
      setOnScreen(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [target, enabled]);
  return onScreen;
}

/**
 * Narrow screens only: once the player card above the list has scrolled away, a compact bar at the
 * bottom keeps the song, play/pause and next in reach. The YouTube player itself never shrinks or
 * hides (its box stays at least 200 px high in the page); tapping the bar scrolls back up to it.
 */
export function MiniPlayer({ playerRef, onShownChange }: { playerRef: RefObject<HTMLElement | null>; onShownChange?: (shown: boolean) => void }) {
  const s = usePlayer();
  const item = currentItem(s);
  const narrow = useNarrow();
  const onScreen = useOnScreen(playerRef, narrow && !!item);
  const shown = narrow && !!item && !onScreen;
  const playing = s.status === 'playing' || s.status === 'loading';

  useEffect(() => onShownChange?.(shown), [shown, onShownChange]);

  if (!shown || !item) return null;
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const expand = () => playerRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });

  return (
    <div className="mini" role="region" aria-label="Mini player">
      {s.clip && (
        <div className="mini-progress">
          <ClipProgress clip={s.clip} compact />
        </div>
      )}
      <button type="button" className="mini-main" onClick={expand} aria-label={`Show the player: ${item.song.name}`}>
        <img className="mini-thumb" src={`https://i.ytimg.com/vi/${item.song.videoId}/default.jpg`} alt="" width={48} height={48} />
        <span className="mini-text">
          <span className="mini-name">{item.song.name}</span>
          <span className="mini-artist">{item.song.artist || (playing ? 'Now playing' : 'Paused')}</span>
        </span>
        <ChevronUpIcon size={18} className="mini-chevron" />
      </button>
      <button type="button" className="icon-btn big sm" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlay}>
        {playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
      </button>
      <button type="button" className="icon-btn" aria-label="Next clip" onClick={next} disabled={!canGoNext(s)}>
        <NextClipIcon />
      </button>
    </div>
  );
}
