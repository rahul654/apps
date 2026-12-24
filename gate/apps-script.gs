/**
 * Password check for the locked apps on https://rahul654.github.io/apps/ (see "Passwords" in README.md).
 *
 * Paste this whole file into a Google Apps Script project and deploy it as a web app
 * (Execute as: Me, Who has access: Anyone). Every locked app has its own password, in
 * Project Settings → Script properties → PASSWORD_<APP>: PASSWORD_DROP, PASSWORD_EDITOR,
 * PASSWORD_APICLIENT, PASSWORD_RECORDER. Changing one there works at once and logs everyone out
 * of that app only; no new deployment is needed. Editing THIS CODE does need one
 * (Deploy → Manage deployments → edit → Version: New version).
 *
 * Requests are POSTs with a JSON text body (text/plain, so browsers send them without a CORS
 * preflight, which Apps Script can't answer). "app" is the app's folder name, e.g. "drop":
 *   {"action":"login","app":"…","password":"…"} → {"ok":true,"token":"…","ttl":43200000[,"key":"…"]}
 *                                                 {"ok":false,"error":"wrong"|"too-many"|"not-configured"}
 *   {"action":"check","app":"…","token":"…"}    → {"ok":true,"ttl":<ms left>[,"key":"…"]}
 *                                                 {"ok":false,"error":"expired"|"changed"|"invalid"}
 *   {"action":"ping"}                           → {"ok":true} (wakes the script up while the user types)
 * Opening the /exec URL in a browser (GET) lists the apps that have a password set.
 *
 * Token = "<expiry ms>.<password version>.<signature>". The signature is an HMAC over the app's
 * name and the rest, with a random secret this script makes on first use and keeps in Script
 * properties (SIGNING_SECRET), so a token can't be made or edited without it and opens one app
 * only. The password version is derived from the app's password, so changing it ends every token
 * of that app. A password itself is never sent back.
 *
 * "key" decrypts the app's files when it's published in encrypted form (built in the private apps
 * repo). It is derived from the BUNDLE_KEY Script property and the app's name, so one app's
 * password never gives another app's key. Only a correct password or a valid token gets it.
 */

var SESSION_MS = 12 * 60 * 60 * 1000; // 12 hours; the lock screen text says "12 hours" too
var MAX_FAILS = 30; // wrong passwords allowed in a row…
var FAIL_WINDOW_S = 600; // …within 10 minutes of each other; then every login waits

function doGet() {
  return json_({ ok: true, service: 'apps-gate', apps: configuredApps_() });
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return json_({ ok: false, error: 'bad-request' });
  }
  if (!req || typeof req !== 'object') return json_({ ok: false, error: 'bad-request' });
  if (req.action === 'ping') return json_({ ok: true });
  var app = String(req.app || '');
  if (!/^[a-z][a-z0-9-]{0,29}$/.test(app)) return json_({ ok: false, error: 'bad-request' });
  if (req.action === 'login') return json_(login_(app, String(req.password || '')));
  if (req.action === 'check') return json_(check_(app, String(req.token || '')));
  return json_({ ok: false, error: 'bad-request' });
}

function login_(app, password) {
  var expected = password_(app);
  if (!expected) return { ok: false, error: 'not-configured' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var cache = CacheService.getScriptCache();
    var failsKey = 'gate:fails:' + app; // counted per app: guessing at one doesn't lock the others
    var fails = Number(cache.get(failsKey) || 0);
    if (fails >= MAX_FAILS) return { ok: false, error: 'too-many' };
    if (!sameText_(password, expected)) {
      cache.put(failsKey, String(fails + 1), FAIL_WINDOW_S);
      return { ok: false, error: 'wrong' };
    }
    cache.remove(failsKey);
    var secret = secret_(true);
    var exp = Date.now() + SESSION_MS;
    var body = exp + '.' + version_(secret, app, expected);
    return withKey_(app, { ok: true, token: body + '.' + sign_(secret, app + '.' + body), ttl: SESSION_MS });
  } finally {
    lock.releaseLock();
  }
}

function check_(app, token) {
  var expected = password_(app);
  var secret = secret_(false);
  var parts = token.split('.');
  if (!expected || !secret || parts.length !== 3) return { ok: false, error: 'invalid' };
  var body = parts[0] + '.' + parts[1];
  if (!sameText_(parts[2], sign_(secret, app + '.' + body))) return { ok: false, error: 'invalid' };
  if (!sameText_(parts[1], version_(secret, app, expected))) return { ok: false, error: 'changed' };
  var left = Number(parts[0]) - Date.now();
  if (!(left > 0)) return { ok: false, error: 'expired' };
  return withKey_(app, { ok: true, ttl: Math.min(left, SESSION_MS) });
}

/** Adds the app's own decryption key (when BUNDLE_KEY is set) to a successful reply. */
function withKey_(app, reply) {
  var master = PropertiesService.getScriptProperties().getProperty('BUNDLE_KEY');
  // Must match appKey() in the private apps repo's tools/encrypt-app.mjs.
  if (master) reply.key = sign_(master, 'bundle:' + app);
  return reply;
}

/** The Script property holding an app's password: "drop" → PASSWORD_DROP, "my-app" → PASSWORD_MY_APP. */
function password_(app) {
  return PropertiesService.getScriptProperties().getProperty('PASSWORD_' + app.toUpperCase().replace(/-/g, '_')) || '';
}

function configuredApps_() {
  var all = PropertiesService.getScriptProperties().getProperties();
  return Object.keys(all)
    .filter(function (name) { return name.indexOf('PASSWORD_') === 0 && all[name]; })
    .map(function (name) { return name.slice('PASSWORD_'.length).toLowerCase().replace(/_/g, '-'); })
    .sort();
}

/** The signing secret; made on first login (callers hold the script lock when create is true). */
function secret_(create) {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('SIGNING_SECRET');
  if (!secret && create) {
    secret = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('SIGNING_SECRET', secret);
  }
  return secret || '';
}

function sign_(secret, text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, secret)).replace(/=+$/, '');
}

function version_(secret, app, password) {
  return sign_(secret, 'password:' + app + ':' + password).slice(0, 16);
}

/** Compares without stopping at the first difference. */
function sameText_(a, b) {
  a = String(a);
  b = String(b);
  var diff = a.length ^ b.length;
  for (var i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
