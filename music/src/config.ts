// The apps-admin Google Apps Script web app URL (ends in /exec), deployed from admin/apps-script/Code.gs
// (see admin/apps-script/PROTOCOL.md "Music pages"). The page asks it for the song list page by page
// ("musicIndex" + "musicPage", public, no login). Paste the URL into the quotes at the end after deploying; empty means "use the bundled
// src/data/catalog.json only". VITE_MUSIC_CATALOG_URL overrides it for local tests (the admin mock
// runs at http://localhost:4339/exec).
export const MUSIC_CATALOG_URL: string = import.meta.env.VITE_MUSIC_CATALOG_URL || 'https://script.google.com/macros/s/AKfycbyprj1JMU1h2pSJSs7MO6sx9M8yu45yypcHMqKoYzTR9l2SUBOCvQi_YX8cvSwqJyGX/exec';
