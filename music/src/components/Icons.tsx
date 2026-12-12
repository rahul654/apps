/**
 * Inline icons: 24×24 viewBox, 1.75 px round strokes in currentColor (play/pause/skip shapes are
 * filled too, so they read at small sizes). Decorative: buttons carry their own aria-label.
 */
import type { ReactNode } from 'react';

type IconProps = { size?: number; className?: string };

function Svg({ size = 20, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {children}
    </svg>
  );
}

export const PlayIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 4.8v14.4a1 1 0 0 0 1.52.85l11.3-7.2a1 1 0 0 0 0-1.7L8.52 3.95A1 1 0 0 0 7 4.8z" fill="currentColor" />
  </Svg>
);

export const PauseIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" />
    <rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" />
  </Svg>
);

/** Previous clip: back to a bar. */
export const PrevClipIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M18 5.5v13l-9.5-6.5z" fill="currentColor" />
    <path d="M6 5v14" />
  </Svg>
);

/** Next clip: forward to a bar. */
export const NextClipIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 5.5v13l9.5-6.5z" fill="currentColor" />
    <path d="M18 5v14" />
  </Svg>
);

/** Previous song: double back. */
export const PrevSongIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M11.5 6v12L3 12z" fill="currentColor" />
    <path d="M21 6v12l-8.5-6z" fill="currentColor" />
  </Svg>
);

/** Next song: double forward. */
export const NextSongIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 6v12l8.5-6z" fill="currentColor" />
    <path d="M12.5 6v12l8.5-6z" fill="currentColor" />
  </Svg>
);

export const ShuffleIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 17h2.2a4 4 0 0 0 3.3-1.75l5-7.5A4 4 0 0 1 16.8 6H21" />
    <path d="m18 3 3 3-3 3" />
    <path d="M3 7h2.2a4 4 0 0 1 3 1.4" />
    <path d="M21 18h-4.2a4 4 0 0 1-3-1.4" />
    <path d="m18 15 3 3-3 3" />
  </Svg>
);

export const RepeatIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m17 2.5 3.5 3.5-3.5 3.5" />
    <path d="M3.5 11.5V10a4 4 0 0 1 4-4h13" />
    <path d="m7 21.5-3.5-3.5 3.5-3.5" />
    <path d="M20.5 12.5V14a4 4 0 0 1-4 4h-13" />
  </Svg>
);

export const MusicIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 18V5.5l11-2V16" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="17.5" cy="16" r="2.5" />
  </Svg>
);

export const StarIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m12 3 2.7 5.6 6.1.85-4.45 4.3 1.08 6.1L12 16.95 6.57 19.85l1.08-6.1L3.2 9.45l6.1-.85z" fill="currentColor" />
  </Svg>
);

export const ChevronUpIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6 15 6-6 6 6" />
  </Svg>
);

export const AlertIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5" />
    <path d="M12 16.5h.01" />
  </Svg>
);

export const RefreshIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
    <path d="M4 3.5V8h4.5" />
    <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
    <path d="M20 20.5V16h-4.5" />
  </Svg>
);

export const ListIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 6h13" />
    <path d="M8 12h13" />
    <path d="M8 18h9" />
    <path d="M3.5 6h.01" />
    <path d="M3.5 12h.01" />
    <path d="M3.5 18h.01" />
  </Svg>
);
