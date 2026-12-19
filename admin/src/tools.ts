import type { IconName } from './components/Icon';

/** The admin tools: cards on the home page and pills in the top bar. Add a tool here, plus its route in App.tsx. */
export type Tool = {
  path: string;
  title: string;
  /** The top bar's pill label. */
  short: string;
  description: string;
  icon: IconName;
  /** The public page it edits (or what it reaches), shown as a tag. */
  page: string;
};

export const TOOLS: readonly Tool[] = [
  {
    path: '/music',
    title: 'Music songs',
    short: 'Music',
    description: 'Categories, songs and the clips the Music Hooks page plays.',
    icon: 'music',
    page: '/apps/music/',
  },
  {
    path: '/portfolio',
    title: 'Portfolio',
    short: 'Portfolio',
    description: 'Every section of the portfolio, plus the resume PDF.',
    icon: 'portfolio',
    page: '/apps/portfolio/',
  },
  {
    path: '/devices',
    title: 'My Devices',
    short: 'Devices',
    description: 'Your joined laptops: online status, files, uploads and downloads, kick or pause.',
    icon: 'devices',
    page: 'file-share hub',
  },
];
