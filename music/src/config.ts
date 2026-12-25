// The Cloudflare Worker, which passes requests on to the apps-admin Google Apps Script
// (see admin/apps-script/PROTOCOL.md "Music pages"). Never put the script's own address here. The page asks it for the song list page by page
// ("musicIndex" + "musicPage", public, no login). Empty means "use the bundled
// src/data/catalog.json only". VITE_MUSIC_CATALOG_URL overrides it for local tests (the admin mock
// runs at http://localhost:4339/exec).
export const MUSIC_CATALOG_URL: string = import.meta.env.VITE_MUSIC_CATALOG_URL || 'https://apps.rahul654.workers.dev/admin';
