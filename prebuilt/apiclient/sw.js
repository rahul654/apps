// Decrypts this app's files as the page loads them. Written into each encrypted build by
// tools/encrypt-app.mjs (private apps repo), which fills in PLAIN: the files left unencrypted, and
// OFFLINE: whether the app also keeps its files on the device ("offline" in tools/apps.json).
//
// Every other file under this folder is AES-256-GCM: 12-byte IV, then ciphertext + tag, with the
// file's path as additional data. The key never leaves memory: the page (boot.js) sends it after
// the site's password gate gave it, and when this worker restarts it asks an open page again.
//
// Offline: every file is kept as it came, still encrypted, on its first load. Files whose address
// changes with their content (assets/, ?v=) are then read from the device and never asked for again.
// The few others (the page, boot.js, the gate) come from the network, and from the device when that
// fails or takes too long. The page can ask for more files to be kept (apps-save); they wait until
// nothing the user is waiting for is loading.
const PLAIN = new Set(["privacy.html","apiclient-proxy.mjs","install-launcher.sh","export-from-postman.mjs","import-to-postman.mjs","pocket-terminal.apk","android-proxy.sh","node-android.txt","node-android-arm64.gz"]);
const OFFLINE = false;
const BASE = new URL('./', self.location).pathname;
const GATE = new URL('../gate/', self.location).pathname;
const STORE = `apps-offline:${BASE}`; // the page reads it too (study/src/store/offline.ts)
const SLOW_MS = 3000;
const encoder = new TextEncoder();
let keyPromise = null;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => {
  const m = e.data;
  if (m?.type === 'apps-bundle-key' && typeof m.key === 'string') keyPromise = importKey(m.key);
  if (!OFFLINE) return;
  if (m?.type === 'apps-offline?') e.ports[0]?.postMessage(true);
  if (m?.type === 'apps-keep') e.waitUntil(keepApp(m).catch(() => {}));
  if (m?.type === 'apps-save') {
    e.waitUntil(
      save(new URL(m.url, self.location).href).then(
        () => e.ports[0].postMessage('saved'),
        () => e.ports[0].postMessage('failed'),
      ),
    );
  }
});

function importKey(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const raw = Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
}

/** Asks the open pages of this app for the key (after this worker was stopped and restarted). */
async function askPages() {
  for (const client of await self.clients.matchAll({ type: 'window' })) {
    const key = await new Promise((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => resolve(null), 3000);
      channel.port1.onmessage = (e) => {
        clearTimeout(timer);
        resolve(typeof e.data?.key === 'string' ? e.data.key : null);
      };
      client.postMessage({ type: 'apps-bundle-key?' }, [channel.port2]);
    });
    if (key) return importKey(key);
  }
  return null;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (OFFLINE && url.pathname.startsWith(GATE)) return e.respondWith(load(e, url.href, false));
  if (!url.pathname.startsWith(BASE)) return;
  const rel = decodeURIComponent(url.pathname.slice(BASE.length));
  if (rel === 'sw.js') return;
  const page = !rel || rel === 'index.html';
  if (page || rel.endsWith('/') || rel === 'boot.js' || PLAIN.has(rel)) {
    if (OFFLINE) e.respondWith(load(e, page ? url.origin + BASE : url.href, false));
    return;
  }
  e.respondWith(decrypt(e, url.href, rel, lasting(url)));
});

async function decrypt(e, href, rel, lasts, again = false) {
  const res = await load(e, href, lasts);
  if (!res.ok) return res;
  keyPromise ??= askPages();
  const key = await keyPromise;
  if (!key) {
    keyPromise = null;
    return new Response('This app is locked.', { status: 403 });
  }
  const data = new Uint8Array(await res.arrayBuffer());
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12), additionalData: encoder.encode(rel) }, key, data.subarray(12));
  } catch {
    // A kept copy from before the key was replaced: load it again, once.
    if (OFFLINE && lasts && !again) {
      await (await store())?.delete(href);
      return decrypt(e, href, rel, lasts, true);
    }
    return new Response('This file could not be decrypted.', { status: 403 });
  }
  const headers = new Headers({ 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream' });
  return new Response(plain, { status: 200, headers });
}

// ---------------------------------------------------------------- files kept on the device

/** The address changes when the content does, so a kept copy is always right. */
const lasting = (url) => url.pathname.startsWith(`${BASE}assets/`) || url.searchParams.has('v');
/** null when the browser gives no storage: the app then works as without it. */
const store = () => caches.open(STORE).catch(() => null);

let loading = 0; // files the user is waiting for
let waiting = [];
const quiet = () => (loading ? new Promise((resolve) => waiting.push(resolve)) : Promise.resolve());
let slowUntil = 0;

/** A file for the page: from the device or the network, and kept on its first load. */
async function load(e, href, lasts) {
  if (!OFFLINE) return fetch(href);
  const files = await store();
  const kept = await files?.match(href);
  if (kept && (lasts || Date.now() < slowUntil)) return kept;
  loading++;
  try {
    const res = await fetch(href, { cache: e.request.cache, ...(kept ? { signal: AbortSignal.timeout(SLOW_MS) } : {}) });
    if (!res.ok) return kept && res.status >= 500 ? kept : res;
    const data = await res.arrayBuffer();
    if (files) e.waitUntil(keep(files, href, res, data).then(() => tell(href), () => {}));
    return copy(res, data);
  } catch (error) {
    if (!kept) throw error;
    slowUntil = Date.now() + 30_000; // the next files of this page don't wait as well
    return kept;
  } finally {
    if (--loading === 0) {
      waiting.forEach((resolve) => resolve());
      waiting = [];
    }
  }
}

const copy = (res, data) => new Response(data, { headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream' } });
const keep = (files, href, res, data) => files.put(href, copy(res, data));

async function tell(href) {
  for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage({ type: 'apps-saved', url: href });
}

/** Keeps a file nobody is waiting for. Fails without a connection or when the device is full. */
async function save(href) {
  const files = await caches.open(STORE);
  if (await files.match(href)) return;
  await quiet();
  const res = await fetch(href, { priority: 'low' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  await keep(files, href, res, await res.arrayBuffer());
  await tell(href);
}

/**
 * Keeps what the app needs to open without a connection, and removes the assets of older builds.
 * `shell`: the page itself and what it loaded before this worker could keep it; `small`: the app's small assets;
 * `assets`: all of them (an app can ask for all of them in `small`); `entry`: the entry module, to know that the kept boot.js is from this build.
 */
async function keepApp({ entry, shell, small, assets }) {
  const files = await caches.open(STORE);
  for (const url of [...shell, ...small]) await save(new URL(url, self.location).href);
  const boot = await files.match(new URL('./boot.js', self.location).href);
  if (!(await boot?.text())?.includes(JSON.stringify(entry))) return;
  const now = new Set(assets.map((a) => new URL(a, self.location).pathname));
  for (const { url } of await files.keys()) {
    const { pathname } = new URL(url);
    if (pathname.startsWith(`${BASE}assets/`) && !now.has(pathname)) await files.delete(url);
  }
  for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage({ type: 'apps-kept' });
}
