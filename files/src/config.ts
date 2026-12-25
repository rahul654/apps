// The files backend: the Cloudflare Worker, which passes requests on to the Google Apps Script
// deployed from apps-script/Code.gs (see "Cloudflare" in README.md). Fine to be public; the script's own
// address isn't, so never put it here. Uploads/deletes need a login token. Empty means "not set up": the page says so.
export const FILES_URL = 'https://apps.rahul654.workers.dev/files';
