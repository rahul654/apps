import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { describePlayerError, loadYouTubeApi, type YTPlayer } from '../lib/youtube';

export type VideoInfo = { duration: number; title: string; author: string };

export type PlayerStatus =
  | { phase: 'loading' }
  | { phase: 'ready'; info: VideoInfo }
  | { phase: 'error'; message: string; code?: number };

const POLL_MS = 250;
/** After this long without a duration, play muted for a moment to make YouTube load the metadata. */
const NUDGE_AFTER = 20;
const GIVE_UP_AFTER = 60;

/**
 * A YouTube player for one video inside `hostRef` (the API replaces a child element we create, so
 * React never owns the iframe). Reads the duration and title once ready; `playClip` plays
 * start..end and pauses at the end.
 */
export function useYouTube(hostRef: RefObject<HTMLElement | null>, videoId: string | null) {
  const [status, setStatus] = useState<PlayerStatus>({ phase: 'loading' });
  const playerRef = useRef<YTPlayer | null>(null);
  const clipTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopClip = useCallback(() => {
    if (clipTimer.current) clearInterval(clipTimer.current);
    clipTimer.current = null;
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!videoId || !host) return;
    let live = true;
    let infoTimer: ReturnType<typeof setInterval> | null = null;
    let mount: HTMLElement | null = null;
    let player: YTPlayer | null = null;
    setStatus({ phase: 'loading' });

    const readInfo = (p: YTPlayer) => {
      let tries = 0;
      let nudged = false;
      infoTimer = setInterval(() => {
        if (!live) return;
        tries++;
        const duration = p.getDuration();
        if (duration > 0) {
          if (infoTimer) clearInterval(infoTimer);
          infoTimer = null;
          if (nudged) {
            p.pauseVideo();
            p.seekTo(0, true);
            p.unMute();
          }
          const data = p.getVideoData?.() ?? {};
          setStatus({ phase: 'ready', info: { duration, title: data.title ?? '', author: data.author ?? '' } });
        } else if (tries === NUDGE_AFTER) {
          nudged = true;
          p.mute();
          p.playVideo();
        } else if (tries >= GIVE_UP_AFTER) {
          if (infoTimer) clearInterval(infoTimer);
          infoTimer = null;
          setStatus({ phase: 'error', message: 'Couldn’t read the video’s length from YouTube.' });
        }
      }, POLL_MS);
    };

    loadYouTubeApi().then(
      (api) => {
        if (!live) return;
        mount = document.createElement('div');
        host.appendChild(mount);
        player = new api.Player(mount, {
          width: '100%',
          height: '100%',
          videoId,
          playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
          events: {
            onReady: () => {
              if (!live || !player) return;
              playerRef.current = player;
              readInfo(player);
            },
            onError: (e) => {
              if (!live) return;
              if (infoTimer) clearInterval(infoTimer);
              infoTimer = null;
              setStatus({ phase: 'error', code: e.data, message: describePlayerError(e.data) });
            },
          },
        });
      },
      (err: unknown) => live && setStatus({ phase: 'error', message: err instanceof Error ? err.message : String(err) }),
    );

    return () => {
      live = false;
      if (infoTimer) clearInterval(infoTimer);
      stopClip();
      playerRef.current = null;
      try {
        player?.destroy();
      } catch {
        /* the iframe is already gone */
      }
      host.replaceChildren();
    };
  }, [hostRef, videoId, stopClip]);

  const playClip = useCallback(
    (start: number, end: number) => {
      const p = playerRef.current;
      if (!p) return;
      stopClip();
      p.seekTo(start, true);
      p.playVideo();
      clipTimer.current = setInterval(() => {
        const cur = playerRef.current;
        if (!cur) return stopClip();
        if (cur.getCurrentTime() >= end) {
          cur.pauseVideo();
          stopClip();
        }
      }, POLL_MS);
    },
    [stopClip],
  );

  const currentTime = useCallback((): number | null => {
    const p = playerRef.current;
    return p ? p.getCurrentTime() : null;
  }, []);

  return { status, playClip, currentTime };
}
