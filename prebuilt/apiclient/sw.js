// Decrypts this app's files as the page loads them. Written into each encrypted build by
// tools/encrypt-app.mjs (private apps repo), which fills in PLAIN: the files left unencrypted.
//
// Every other file under this folder is AES-256-GCM: 12-byte IV, then ciphertext + tag, with the
// file's path as additional data. The key never leaves memory: the page (boot.js) sends it after
// the site's password gate gave it, and when this worker restarts it asks an open page again.
const PLAIN = new Set(["privacy.html","apiclient-proxy.mjs","install-launcher.sh","export-from-postman.mjs","import-to-postman.mjs","pocket-terminal.apk","android-proxy.sh","node-android.txt","node-android-arm64.gz"]);
const BASE = new URL('./', self.location).pathname;
const encoder = new TextEncoder();
let keyPromise = null;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => {
  if (e.data?.type === 'apps-bundle-key' && typeof e.data.key === 'string') keyPromise = importKey(e.data.key);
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
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  const rel = decodeURIComponent(url.pathname.slice(BASE.length));
  if (!rel || rel.endsWith('/') || rel === 'index.html' || rel === 'sw.js' || rel === 'boot.js' || PLAIN.has(rel)) return;
  e.respondWith(decrypt(url.href, rel));
});

async function decrypt(href, rel) {
  const res = await fetch(href);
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
    return new Response('This file could not be decrypted.', { status: 403 });
  }
  const headers = new Headers({ 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream' });
  return new Response(plain, { status: 200, headers });
}
