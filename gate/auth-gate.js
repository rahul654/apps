// Password gate of a locked app. scripts/build-site.mjs adds it to that app's built
// index.html, with the app's name in data-app (see gate/inject.mjs) and renames the page's own <script type="module"> tags to
// type="text/x-gated-module", so the app doesn't run until this script starts it.
//
// The password is checked by the Apps Script at GATE_URL (gate/apps-script.gs). It keeps casual
// visitors out; it is not access control: GitHub Pages serves every file to anyone who asks.
import { callGate, GateError, MESSAGES, OLD_SESSION_KEYS, readOffline, readSession, SESSION_MS, sessionFrom, sessionKeyFor, withKey } from './core.js';
import { GATE_URL } from './config.js';

const root = document.documentElement;
const { app: APP, offlineDays } = document.querySelector('script[data-apps-gate]').dataset; // e.g. "drop"
/** Days an app that works offline opens after its last login while there's no connection; 0 = never. */
const OFFLINE_DAYS = Number(offlineDays) || 0;
const SESSION_KEY = sessionKeyFor(APP);
const CHECK_EVERY_MS = 15_000;

const storage = {
  available: (() => {
    try {
      localStorage.setItem(`${SESSION_KEY}:probe`, '1');
      localStorage.removeItem(`${SESSION_KEY}:probe`);
      return true;
    } catch {
      return false;
    }
  })(),
  get() {
    try {
      return localStorage.getItem(SESSION_KEY);
    } catch {
      return null;
    }
  },
  set(session) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      /* private mode: the session lasts as long as this page */
    }
  },
  remove() {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
  },
};

let session = null; // the session this page is open with; `offlineSince` when only the lack of a connection keeps it open
let appsStarted = false;
/** Callers of appsGate.key() waiting for the session's key (it comes with the next check or login). */
let keyWaiters = [];

function keyArrived() {
  if (!session?.key) return;
  for (const resolve of keyWaiters) resolve(session.key);
  keyWaiters = [];
}

// For encrypted apps (their boot.js): the key that decrypts them, once this page is unlocked, and
// a way to ask for the password again when the key doesn't fit (it was replaced).
window.appsGate = {
  key: () => (session?.key ? Promise.resolve(session.key) : new Promise((resolve) => keyWaiters.push(resolve))),
  relogin(message) {
    storage.remove();
    lock(message ?? MESSAGES.invalid);
  },
};

// ---------------------------------------------------------------- open / lock

function startApps() {
  if (appsStarted) return;
  appsStarted = true;
  for (const old of document.querySelectorAll('script[type="text/x-gated-module"]')) {
    const s = document.createElement('script');
    for (const { name, value } of old.attributes) if (name !== 'type') s.setAttribute(name, value);
    s.type = 'module';
    if (!old.hasAttribute('src')) s.textContent = old.textContent;
    old.replaceWith(s);
  }
}

function open(s) {
  session = s;
  keyArrived();
  root.dataset.gate = 'open';
  document.body.inert = false;
  overlay.hide();
  startApps();
}

function lock(message) {
  session = null;
  root.dataset.gate = 'locked';
  document.body.inert = true;
  overlay.show(message);
  // Wakes the script while the user types, and shows whether it can be reached at all.
  callGate(GATE_URL, { action: 'ping' }, { timeoutMs: 10_000 }).catch(openOffline);
  if (!navigator.onLine) openOffline();
}

/** Opens a locked page whose login has ended but which may still be used without a connection. */
function openOffline() {
  const last = session ? null : readOffline(storage.get(), Date.now(), OFFLINE_DAYS);
  if (last) open({ ...last, offlineSince: Date.now() });
}

/** Whether an ended session may stay open: no connection, or opened without one in the last 12 hours. */
function mayStay(now) {
  if (!readOffline(storage.get(), now, OFFLINE_DAYS)) return false;
  if (!navigator.onLine) session.offlineSince ??= now;
  return !navigator.onLine || now - (session.offlineSince ?? 0) < SESSION_MS;
}

/** Locks the page when its session has ended (expired, removed, or replaced in another tab). */
function recheck() {
  const now = Date.now();
  if (!session) {
    // Another tab may have unlocked meanwhile.
    const stored = readSession(storage.get(), now);
    if (stored) open(stored);
    return;
  }
  if (!storage.available) {
    if (session.exp <= now) lock(MESSAGES.expired);
    return;
  }
  const stored = readSession(storage.get(), now);
  if (!stored) {
    if (!mayStay(now)) lock(MESSAGES.expired);
  } else {
    session = stored; // possibly a newer login from another tab
    keyArrived();
  }
}

/** Asks the script whether this page's token is still good (signature, password, expiry). */
async function verify() {
  const checked = session;
  let reply;
  try {
    reply = await callGate(GATE_URL, { action: 'check', app: APP, token: checked.token });
  } catch {
    return; // offline or the script is unreachable: an unexpired session keeps working
  }
  if (reply.ok) {
    if (session !== checked) return;
    const next = withKey(checked, reply.key);
    if (next !== checked) {
      session = next;
      storage.set(next);
      keyArrived();
    }
    return;
  }
  if (session !== checked) return;
  if (readSession(storage.get(), Date.now())?.token === checked.token) storage.remove();
  lock(MESSAGES[reply.error] ?? MESSAGES.invalid);
}

/** @returns {Promise<boolean>} false for a wrong password; throws GateError for other problems */
async function unlock(password) {
  const reply = await callGate(GATE_URL, { action: 'login', app: APP, password });
  if (!reply.ok) {
    if (reply.error === 'wrong') return false;
    throw new GateError(reply.error);
  }
  const fresh = sessionFrom(reply.token, reply.ttl, Date.now(), reply.key);
  if (!fresh) throw new GateError('bad-request');
  storage.set(fresh);
  open(fresh);
  return true;
}

// ---------------------------------------------------------------- lock screen

const overlay = (() => {
  const host = document.createElement('apps-gate');
  host.setAttribute('style', 'all: initial; position: fixed; inset: 0; z-index: 2147483647; display: none;');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { color-scheme: light dark; }
      /* Colours and shapes from docs/design-system.md (keep in step). */
      .wrap {
        --bg: #f5f6fb; --card: #ffffff; --text: #11142a; --muted: #4d546b; --border: #e3e6ef;
        --accent: #6d5dfc; --accent-hover: #5a4af0; --accent-text: #ffffff; --error: #d33a4c;
        --ring: 0 0 0 3px rgba(109, 93, 252, 0.35);
        --glow: none;
        position: fixed; inset: 0; display: grid; place-items: center; padding: 16px; box-sizing: border-box;
        background: var(--glow), var(--bg); color: var(--text); overflow: auto;
        font: 15px/1.55 system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      @media (prefers-color-scheme: dark) {
        .wrap { --bg: #0a0c14; --card: #12152199; --text: #eef0fa; --muted: #a7adc4; --border: #252a3f;
                --accent: #8b7dff; --accent-hover: #a094ff; --accent-text: #0a0c14; --error: #fb7185;
                --ring: 0 0 0 3px rgba(139, 125, 255, 0.45);
                --glow: none; }
      }
      form { width: min(380px, 100%); box-sizing: border-box; padding: 32px 28px 28px; background: var(--card);
             border: 1px solid var(--border); border-radius: 18px; text-align: center;
             box-shadow: 0 2px 6px rgba(17, 20, 42, 0.06), 0 12px 32px rgba(17, 20, 42, 0.08);
             backdrop-filter: blur(12px); }
      .icon { width: 56px; height: 56px; margin: 0 auto 16px; border-radius: 18px; display: grid; place-items: center;
              color: #fff; background: linear-gradient(135deg, #6d5dfc 0%, #a855f7 55%, #ec4899 100%);
              box-shadow: 0 10px 30px rgba(109, 93, 252, 0.35); }
      h1 { margin: 0 0 4px; font-size: 22px; font-weight: 750; letter-spacing: -0.01em; }
      p { margin: 0; color: var(--muted); font-size: 14px; }
      label { display: block; margin: 22px 0 6px; font-weight: 600; font-size: 13.5px; color: var(--muted); text-align: left; }
      input { width: 100%; height: 44px; box-sizing: border-box; padding: 0 14px; font: inherit; color: var(--text);
              background: transparent; border: 1px solid var(--border); border-radius: 12px; outline: none; }
      input:focus-visible { border-color: var(--accent); box-shadow: var(--ring); }
      button { width: 100%; height: 44px; margin-top: 14px; padding: 0 14px; font: inherit; font-weight: 650; cursor: pointer;
               color: var(--accent-text); background: var(--accent); border: 0; border-radius: 12px;
               transition: background 150ms ease-out; }
      button:hover { background: var(--accent-hover); }
      button:focus-visible { outline: none; box-shadow: var(--ring); }
      button:disabled { opacity: 0.6; cursor: progress; }
      .error { min-height: 1.3em; margin-top: 10px; color: var(--error); font-size: 13px; }
      .note { margin-top: 6px; font-size: 12.5px; }
      @media (prefers-reduced-motion: reduce) { button { transition: none; } }
    </style>
    <div class="wrap">
      <form novalidate>
        <div class="icon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></div>
        <h1>This app is locked</h1>
        <p class="lead">Enter this app’s password to continue.</p>
        <input type="text" name="username" autocomplete="username" value="${APP}" hidden />
        <label for="gate-password">Password</label>
        <input id="gate-password" name="password" type="password" autocomplete="current-password" required />
        <button type="submit">Unlock</button>
        <div class="error" role="alert" aria-live="assertive"></div>
        <p class="note">You’ll stay unlocked on this browser for 12 hours.${OFFLINE_DAYS ? ` What it saved opens without internet for ${OFFLINE_DAYS} days.` : ''}</p>
      </form>
    </div>`;

  const form = shadow.querySelector('form');
  const input = shadow.querySelector('#gate-password');
  const button = shadow.querySelector('button');
  const error = shadow.querySelector('.error');
  const lead = shadow.querySelector('.lead');

  // Keys and clipboard events typed here must not reach the app's own shortcuts underneath.
  for (const type of ['keydown', 'keyup', 'keypress', 'paste', 'copy', 'cut', 'beforeinput', 'input']) {
    host.addEventListener(type, (e) => e.stopPropagation());
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (button.disabled) return;
    const password = input.value;
    if (!password) {
      error.textContent = 'Enter the password.';
      input.focus();
      return;
    }
    button.disabled = true;
    button.textContent = 'Checking…';
    error.textContent = '';
    try {
      if (await unlock(password)) {
        input.value = '';
        return;
      }
      error.textContent = MESSAGES.wrong;
      input.select();
    } catch (err) {
      error.textContent = err instanceof GateError ? err.message : MESSAGES['bad-request'];
    } finally {
      button.disabled = false;
      button.textContent = 'Unlock';
    }
    input.focus();
  });

  return {
    show(message) {
      if (!host.isConnected) root.appendChild(host);
      host.style.display = 'block';
      lead.textContent = message || 'Enter this app’s password to continue.';
      error.textContent = GATE_URL ? '' : MESSAGES['no-url'];
      input.focus();
    },
    hide() {
      host.style.display = 'none';
      input.value = '';
    },
  };
})();

// ---------------------------------------------------------------- start

for (const key of OLD_SESSION_KEYS) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

const saved = readSession(storage.get(), Date.now());
if (saved) {
  open(saved);
  verify();
} else if (readOffline(storage.get(), Date.now(), OFFLINE_DAYS)) {
  lock(MESSAGES.expired);
} else {
  storage.remove();
  lock();
}

setInterval(recheck, CHECK_EVERY_MS);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && recheck());
window.addEventListener('storage', (e) => e.key === SESSION_KEY && recheck());
window.addEventListener('offline', openOffline);
window.addEventListener('pageshow', (e) => e.persisted && recheck()); // back/forward cache
