// Constants shared by the page and the build (vite.config.ts → scripts/prerender.ts). No browser APIs and
// no import.meta.env here, so Node can load it at build time.

/** The Cloudflare Worker in front of the apps-admin Google Apps Script. Never put the script's own address here. */
export const DEFAULT_SCRIPT_URL =
  'https://apps.rahul654.workers.dev/admin';

/** Where this app is published: the canonical URL in the built HTML and the sitemap. */
export const SITE_URL = 'https://rahul654.github.io/apps/portfolio/';

/**
 * Search focus: the built page's meta description (Open Graph/Twitter too) and the former employers named in its
 * JSON-LD. Priority search: "Rahul Gupta Reliance". The visible page still comes from the admin content.
 */
export const SEO_DESCRIPTION =
  'Rahul Gupta – Senior Software Engineer, former Technical Manager at Reliance Nippon Life Insurance (RNLIC), Mumbai. Builds web and mobile products end to end.';
export const SEO_ALUMNI_OF = ['Reliance Nippon Life Insurance'] as const;
