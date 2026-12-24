/**
 * Loads the YouTube IFrame Player API on demand and wraps the few `YT.Player` calls the admin
 * page uses (same loader as music/src/lib/youtube.ts). Types are declared here (no @types package).
 */

export interface YTVideoData {
  video_id?: string;
  title?: string;
  author?: string;
}

export interface YTPlayer {
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  getCurrentTime(): number;
  getDuration(): number;
  getVideoData?(): YTVideoData;
  getPlayerState(): number;
  destroy(): void;
}

export interface YTEvent<T = unknown> {
  target: YTPlayer;
  data: T;
}

export interface YTPlayerOptions {
  width?: string | number;
  height?: string | number;
  videoId?: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (e: YTEvent) => void;
    onStateChange?: (e: YTEvent<number>) => void;
    onError?: (e: YTEvent<number>) => void;
  };
}

export interface YTNamespace {
  Player: new (el: HTMLElement, options: YTPlayerOptions) => YTPlayer;
}

declare global {
  interface Window {
    YT?: Partial<YTNamespace>;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const PlayerState = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;
export const IFRAME_API_URL = 'https://www.youtube.com/iframe_api';

let apiPromise: Promise<YTNamespace> | null = null;

function readyApi(): YTNamespace | null {
  const yt = window.YT;
  return yt && typeof yt.Player === 'function' ? (yt as YTNamespace) : null;
}

/** Injects the API script on first call; later calls share the same promise. A failed load can be retried. */
export function loadYouTubeApi(): Promise<YTNamespace> {
  const ready = readyApi();
  if (ready) return Promise.resolve(ready);
  apiPromise ??= new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      const api = readyApi();
      if (api) resolve(api);
      else reject(new Error('The YouTube player API loaded without a Player.'));
    };
    const script = document.createElement('script');
    script.src = IFRAME_API_URL;
    script.async = true;
    script.onerror = () => {
      script.remove();
      window.onYouTubeIframeAPIReady = previous;
      apiPromise = null;
      reject(new Error('Couldn’t load the YouTube player. Check your connection or any content blocker.'));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

/** True for the codes that mean the owner blocks playing the video on other sites. */
export function isEmbedBlocked(code: number): boolean {
  return code === 101 || code === 150;
}

export function describePlayerError(code: number): string {
  switch (code) {
    case 2:
      return 'YouTube rejected the video id.';
    case 5:
      return 'This video can’t play in the browser’s player.';
    case 100:
      return 'The video was removed or is private.';
    case 101:
    case 150:
      return 'The owner doesn’t allow playing this video on other sites (embedding blocked).';
    default:
      return `YouTube couldn’t play it (error ${code}).`;
  }
}
