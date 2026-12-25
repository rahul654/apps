// The admin backend: the Cloudflare Worker, which passes requests on to the Google Apps Script
// deployed from apps-script/Code.gs (see apps-script/PROTOCOL.md). Fine to be public; the script's own
// address isn't, so never put it here. Every change needs a login token. Empty means "not
// set up": the page says "Not connected yet". VITE_ADMIN_URL overrides it for local testing.
export const ADMIN_URL = 'https://apps.rahul654.workers.dev/admin';
