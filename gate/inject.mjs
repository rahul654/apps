// Build-time half of the password gate (Node only; used by scripts/build-site.mjs).

/**
 * App folders in this repo that ask for a password (their own: PASSWORD_<APP> in the gate's Apps
 * Script). Every other app folder is open to everyone. The encrypted apps in prebuilt/ are always
 * locked, they can't open without the key the gate hands out.
 */
export const LOCKED_APPS = ['drop'];

/**
 * Apps that keep their files on the device: without a connection they open for this many days after
 * the last login, instead of its 12 hours. With a connection the 12 hours hold.
 */
export const OFFLINE_DAYS = { study: 30, editor: 30 };

/** Files copied to _site/gate/. Everything else in gate/ (this file, tests) stays out of the site. */
export const GATE_FILES = ['auth-gate.js', 'core.js', 'config.js'];

const MARKER = 'data-apps-gate';
// Until auth-gate.js has opened the page, nothing in <body> shows; if the gate can't load, it stays hidden.
const HIDE_CSS = 'html:not([data-gate="open"]) body{visibility:hidden!important}';

/**
 * Adds the gate to one built page.
 * - Renames every <script type="module"> to type="text/x-gated-module" (inert) so the app only
 *   starts when auth-gate.js puts them back after a correct password.
 * - Inserts the hiding style and the gate script at the start of <head>.
 * @param {string} html the page
 * @param {string} gateDir URL of the _site/gate/ folder relative to the page, ending in "/"
 * @param {string} app the app's folder name; picks its password and session
 */
export function injectGate(html, gateDir, app) {
  if (html.includes(MARKER)) throw new Error('The page already has the password gate.');
  if (!/^[a-z][a-z0-9-]{0,29}$/.test(app ?? '')) throw new Error(`Not an app name: ${app}`);
  const head = /<head\b[^>]*>/i.exec(html);
  if (!head) throw new Error('The page has no <head>.');
  const days = OFFLINE_DAYS[app];
  const tags =
    `\n    <style ${MARKER}>${HIDE_CSS}</style>` +
    `\n    <script ${MARKER} data-app="${app}"${days ? ` data-offline-days="${days}"` : ''} type="module" src="${gateDir}auth-gate.js"></script>`;
  const at = head.index + head[0].length;
  const withGate = html.slice(0, at) + tags + html.slice(at);
  // Runs after inserting, so the gate's own tag (it has the marker before type) is left alone.
  return withGate.replace(/<script\b(?![^>]*\bdata-apps-gate\b)([^>]*?)\stype\s*=\s*(["']?)module\2(?=[\s>/])/gi, '<script$1 type="text/x-gated-module"');
}
