// Password gate: browser-side helpers shared by auth-gate.js and the tests. No DOM.
//
// Every locked app has its own password and its own session. The password is checked by a Google
// Apps Script web app (gate/apps-script.gs), never in the page. A correct password returns a signed token; the page keeps {v, token, exp[, key]} in localStorage
// and asks the script to check the token on every page load. exp is worked out from the ttl the
// script returns and this device's clock, so a wrong clock can't make a login last longer.

/** localStorage key of one app's session ("drop" → apps:gate:v3:drop). */
export const sessionKeyFor = (app) => `apps:gate:v3:${app}`;
/** Sessions of the time when one password opened every app. */
export const OLD_SESSION_KEYS = ['apps:gate:v1', 'apps:gate:v2'];
export const SESSION_MS = 12 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export const REQUEST_TIMEOUT_MS = 15_000; // Apps Script can take a few seconds to wake up

/** What each error from the script (or the network) means to the person at the lock screen. */
export const MESSAGES = {
  wrong: 'That password isn’t right.',
  'too-many': 'Too many wrong passwords. Wait 10 minutes and try again.',
  'not-configured': 'The password isn’t set up yet (PASSWORD_<APP> in the Apps Script’s Script properties).',
  'no-url': 'The login service isn’t set up yet (GATE_URL in gate/config.js).',
  network: 'Couldn’t reach the login service. Check your connection and try again.',
  expired: 'Your 12 hours are up. Enter the password again.',
  changed: 'The password was changed. Enter the new one.',
  invalid: 'Please sign in again.',
  'bad-request': 'Something went wrong. Try again.',
};

export class GateError extends Error {
  constructor(code) {
    super(MESSAGES[code] ?? MESSAGES['bad-request']);
    this.code = code;
  }
}

/**
 * POSTs one request to the Apps Script and returns its JSON reply.
 * The body goes as text/plain: a "simple" request, so there's no CORS preflight (Apps Script
 * can't answer OPTIONS). Throws GateError('network') when there's no usable reply.
 */
export async function callGate(url, body, { fetchImpl = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  if (!url) throw new GateError('no-url');
  let reply;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    reply = await res.json();
  } catch {
    throw new GateError('network');
  }
  if (!reply || typeof reply !== 'object' || typeof reply.ok !== 'boolean') throw new GateError('network');
  return reply;
}

/** Key strings the script may send: base64url of 32 bytes (the encrypted apps' AES key). */
const isKey = (k) => typeof k === 'string' && /^[A-Za-z0-9_-]{43}$/.test(k);

/** A session from a login reply; null when the reply isn't usable. `key` decrypts the encrypted apps. */
export function sessionFrom(token, ttl, now, key) {
  if (typeof token !== 'string' || !token || !Number.isFinite(ttl) || ttl <= 0) return null;
  return { v: 3, token, exp: now + Math.min(ttl, SESSION_MS), ...(isKey(key) ? { key } : {}) };
}

/** Parses a stored session, ended or not; null when missing or malformed. */
function parseSession(raw, now) {
  if (typeof raw !== 'string') return null;
  let s;
  try {
    s = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!s || s.v !== 3 || typeof s.token !== 'string' || !s.token || !Number.isFinite(s.exp)) return null;
  // A session can't end more than SESSION_MS from now (edited, or the clock was set back).
  if (s.exp > now + SESSION_MS) return null;
  return { v: 3, token: s.token, exp: s.exp, ...(isKey(s.key) ? { key: s.key } : {}) };
}

/** Parses a stored session; null when missing, malformed or expired. */
export function readSession(raw, now) {
  const s = parseSession(raw, now);
  return s && s.exp > now ? s : null;
}

/**
 * The last login of an app that works without a connection (OFFLINE_DAYS in inject.mjs), for when
 * the password can't be checked: good for `days` after that login, even though its 12 hours are up.
 */
export function readOffline(raw, now, days) {
  const s = days > 0 ? parseSession(raw, now) : null;
  return s?.key && now < s.exp - SESSION_MS + days * DAY_MS ? s : null;
}

/** The session with the key from a check reply (same object when nothing changes). */
export function withKey(session, key) {
  return isKey(key) && session.key !== key ? { ...session, key } : session;
}
