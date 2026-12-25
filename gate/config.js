// The password gate's login service: the Cloudflare Worker, which passes logins on to the Google
// Apps Script made from gate/apps-script.gs (see "Cloudflare" in README.md). Fine to be public; the
// script's own address isn't, so never put it here. Empty means "not set up": every page stays locked and says so.
export const GATE_URL = 'https://apps.rahul654.workers.dev/gate';
