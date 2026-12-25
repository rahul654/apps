// Runs admin/apps-script/Code.gs in Node with stand-ins for the Apps Script services it uses
// and an in-memory fake of the Drive REST API it calls through UrlFetchApp. For the tests
// (code.test.mjs) and the local mock server (mock-server.mjs). Node only; not part of the site.
// Adapted from files/apps-script/runtime.mjs (copied, not imported: each app stands alone).
//
// Only what Code.gs uses is faked. Using another Apps Script API or Drive endpoint in Code.gs
// means adding it here, or the tests fail with "not faked".
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';

// import.meta.dirname: under vitest's jsdom environment import.meta.url isn't a file: URL.
const SOURCE = readFileSync(join(import.meta.dirname ?? dirname(fileURLToPath(import.meta.url)), 'Code.gs'), 'utf8');
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const CACHE_VALUE_BYTES = 100 * 1024; // CacheService's limit per key
const CACHE_MAX_S = 21600;

// Apps Script byte arrays are Java bytes: numbers from -128 to 127.
const toJava = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
const fromJava = (bytes) => Buffer.from(bytes.map((b) => b & 0xff));

/** Turns a UrlFetchApp payload (string, Java bytes or blob) into a Buffer. */
function payloadBuffer(payload) {
  if (payload === undefined || payload === null) return Buffer.alloc(0);
  if (typeof payload === 'string') return Buffer.from(payload, 'utf8');
  if (Array.isArray(payload)) return fromJava(payload);
  if (typeof payload.getBytes === 'function') return fromJava(payload.getBytes());
  throw new Error('fake UrlFetchApp: unknown payload');
}

function blob(buf, type = '') {
  return {
    getBytes: () => toJava(buf),
    getDataAsString: () => buf.toString('utf8'),
    getContentType: () => type,
  };
}

/** In-memory Drive: files and folders, with sharing kept so tests can check nothing is shared. */
export class FakeDrive {
  constructor({ pageSize = 1000 } = {}) {
    // id → { id, name, mimeType, parents, createdTime, appProperties, content, permissions, sharing, trashed }
    this.files = new Map();
    this.pageSize = pageSize; // lower it to test paging
    this.failures = []; // queued { match(method, url), code } answers for the next matching calls
    this.calls = [];
    this.clock = 0;
  }

  /** The next `count` calls that match get `code` instead of a real answer. */
  failNext(code, match = () => true, count = 1) {
    for (let i = 0; i < count; i++) this.failures.push({ code, match });
  }

  addFile(meta, content = Buffer.alloc(0)) {
    const id = meta.id ?? randomUUID().replace(/-/g, '').slice(0, 28);
    this.clock = Math.max(this.clock + 1, Date.now()); // real time, but never two files at the same ms
    const createdTime = new Date(this.clock).toISOString();
    const file = { id, parents: [], appProperties: undefined, permissions: [], sharing: undefined, trashed: false, createdTime, ...meta, content: Buffer.from(content) };
    this.files.set(id, file);
    return file;
  }

  /** Files directly inside a folder, not trashed, newest first. */
  children(folderId) {
    return [...this.files.values()].filter((f) => !f.trashed && f.parents.includes(folderId)).sort((a, b) => b.createdTime.localeCompare(a.createdTime));
  }

  resource(f) {
    const out = { id: f.id, name: f.name, mimeType: f.mimeType, createdTime: f.createdTime, parents: [...f.parents], trashed: f.trashed };
    if (f.mimeType !== FOLDER_MIME) out.size = String(f.content.length); // Drive sends size as a string
    if (f.appProperties) out.appProperties = { ...f.appProperties };
    return out;
  }

  fetch(url, params = {}) {
    const method = (params.method || 'get').toLowerCase();
    const headers = Object.fromEntries(Object.entries(params.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    this.calls.push({ method, url });
    if (headers.authorization !== 'Bearer fake-oauth-token') return res(401, '{"error":"no auth"}');
    const failure = this.failures.findIndex((f) => f.match(method, url));
    if (failure >= 0) return res(this.failures.splice(failure, 1)[0].code, '{"error":{"message":"injected failure"}}');

    const u = new URL(url);
    const body = payloadBuffer(params.payload);
    const path = u.pathname;

    if (path === '/drive/v3/files' && method === 'get') {
      const m = /^'([^']+)' in parents and trashed = false$/.exec(u.searchParams.get('q') || '');
      if (!m) return res(400, '{"error":"bad q"}');
      if (u.searchParams.get('orderBy') !== 'createdTime desc') return res(400, '{"error":"fake Drive only sorts by createdTime desc"}');
      const all = this.children(m[1]);
      const start = Number(u.searchParams.get('pageToken') || 0);
      const size = Math.min(Number(u.searchParams.get('pageSize') || 100), this.pageSize);
      const page = all.slice(start, start + size).map((f) => this.resource(f));
      const next = start + size < all.length ? { nextPageToken: String(start + size) } : {};
      return res(200, JSON.stringify({ files: page, ...next }));
    }

    let m = /^\/drive\/v3\/files\/([\w-]+)$/.exec(path);
    if (m) {
      const f = this.files.get(m[1]);
      if (!f) return res(404, '{"error":"not found"}');
      if (method === 'get' && u.searchParams.get('alt') === 'media') return res(200, f.content);
      if (method === 'get') return res(200, JSON.stringify(this.resource(f)));
      if (method === 'patch') {
        const patch = JSON.parse(body.toString('utf8'));
        if (patch.trashed !== undefined) f.trashed = Boolean(patch.trashed);
        return res(200, JSON.stringify(this.resource(f)));
      }
    }

    m = /^\/drive\/v3\/files\/([\w-]+)\/copy$/.exec(path);
    if (m && method === 'post') {
      const f = this.files.get(m[1]);
      if (!f || f.trashed) return res(404, '{"error":"not found"}');
      const meta = JSON.parse(body.toString('utf8') || '{}');
      for (const [k, v] of Object.entries(meta.appProperties || {})) if (typeof v !== 'string') return res(400, `{"error":"appProperties.${k} must be a string"}`);
      const copy = this.addFile({ name: meta.name ?? `Copy of ${f.name}`, mimeType: f.mimeType, parents: meta.parents || [...f.parents], appProperties: meta.appProperties }, f.content);
      return res(200, JSON.stringify(this.resource(copy)));
    }

    m = /^\/upload\/drive\/v3\/files\/([\w-]+)$/.exec(path);
    if (m && method === 'patch' && u.searchParams.get('uploadType') === 'media') {
      const f = this.files.get(m[1]);
      if (!f) return res(404, '{"error":"not found"}');
      f.content = body;
      return res(200, JSON.stringify(this.resource(f)));
    }

    if (path === '/upload/drive/v3/files' && u.searchParams.get('uploadType') === 'multipart' && method === 'post') {
      const boundary = /boundary=([^;]+)/.exec(params.contentType || '')?.[1];
      if (!boundary) return res(400, '{"error":"no boundary"}');
      const parts = splitMultipart(body, boundary);
      if (parts.length !== 2) return res(400, '{"error":"need 2 parts"}');
      const meta = JSON.parse(parts[0].toString('utf8'));
      const f = this.addFile({ name: meta.name, mimeType: meta.mimeType, parents: meta.parents || [], appProperties: meta.appProperties }, parts[1]);
      return res(200, JSON.stringify(this.resource(f)));
    }

    throw new Error(`fake Drive: ${method.toUpperCase()} ${url} not faked`);
  }
}

function splitMultipart(buf, boundary) {
  const text = buf.toString('latin1'); // byte-preserving
  const parts = text.split(`--${boundary}`).slice(1, -1);
  return parts.map((p) => {
    const at = p.indexOf('\r\n\r\n');
    return Buffer.from(p.slice(at + 4, p.length - 2), 'latin1');
  });
}

function res(code, body) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
  return {
    getResponseCode: () => code,
    getAllHeaders: () => ({}),
    getContentText: () => buf.toString('utf8'),
    getContent: () => toJava(buf),
    getBlob: () => blob(buf),
  };
}

/** A DriveApp Folder stand-in. Sharing is recorded on the file so tests can check it stays private. */
function folderObject(drive, f) {
  return {
    getId: () => f.id,
    getUrl: () => `https://drive.google.com/drive/folders/${f.id}`,
    createFolder: (name) => folderObject(drive, drive.addFile({ name, mimeType: FOLDER_MIME, parents: [f.id] })),
    setSharing(access, permission) {
      f.sharing = `${access}:${permission}`;
      return this;
    },
  };
}

/**
 * Loads Code.gs.
 * @param {{ password?: string, props?: Record<string,string>, clock?: { now: number }, drive?: FakeDrive }} [options]
 */
export function loadAdminScript({ password, props: extra = {}, clock, drive = new FakeDrive() } = {}) {
  const props = new Map(Object.entries(extra));
  if (password !== undefined) props.set('ADMIN_PASSWORD', password);
  const cache = new Map();
  const now = () => clock?.now ?? Date.now();
  const logs = [];

  class ScriptDate extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(now());
    }
    static now() {
      return now();
    }
  }

  const cachePut = (k, v, seconds = 600) => {
    const value = String(v);
    if (Buffer.byteLength(value, 'utf8') > CACHE_VALUE_BYTES) throw new Error(`Argument too large: value (${k})`);
    if (seconds > CACHE_MAX_S) throw new Error('fake CacheService: expiration over 6 hours');
    cache.set(k, { value, until: now() + seconds * 1000 });
  };
  const cacheGet = (k) => {
    const e = cache.get(k);
    return e && e.until > now() ? e.value : null;
  };

  const sandbox = {
    Date: ScriptDate,
    JSON,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    encodeURIComponent,
    Logger: { log: (m) => logs.push(String(m)) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => props.set(k, String(v)),
        setProperties: (values) => {
          for (const [k, v] of Object.entries(values)) props.set(k, String(v));
        },
        deleteProperty: (k) => props.delete(k),
        getProperties: () => Object.fromEntries(props),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: cacheGet,
        getAll: (keys) => Object.fromEntries(keys.map((k) => [k, cacheGet(k)]).filter(([, v]) => v !== null)),
        put: cachePut,
        putAll: (values, seconds) => {
          for (const [k, v] of Object.entries(values)) cachePut(k, v, seconds);
        },
        remove(k) {
          cache.delete(k);
        },
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getOAuthToken: () => 'fake-oauth-token' },
    UrlFetchApp: { fetch: (url, params) => drive.fetch(url, params) },
    DriveApp: {
      createFolder: (name) => folderObject(drive, drive.addFile({ name, mimeType: FOLDER_MIME, parents: ['root'] })),
      getFolderById(id) {
        const f = drive.files.get(id);
        if (!f || f.mimeType !== FOLDER_MIME) throw new Error(`No item with the given ID could be found: ${id}`);
        return folderObject(drive, f);
      },
    },
    Utilities: {
      getUuid: () => randomUUID(),
      computeHmacSha256Signature: (value, key) => toJava(createHmac('sha256', String(key)).update(String(value)).digest()),
      base64EncodeWebSafe: (bytes) => fromJava(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64Encode: (data) => (typeof data === 'string' ? Buffer.from(data, 'utf8') : fromJava(data)).toString('base64'),
      base64Decode: (text) => {
        // Strict like Apps Script, which throws on input that isn't base64 (Node's decoder skips bad characters).
        if (typeof text !== 'string' || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw new Error('Could not decode string.');
        return toJava(Buffer.from(text, 'base64'));
      },
      newBlob: (data, type) => blob(typeof data === 'string' ? Buffer.from(data, 'utf8') : fromJava(data), type),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ text, mimeType: 'text/plain', setMimeType(m) { this.mimeType = m; return this; } }),
    },
  };
  createContext(sandbox);
  runInContext(SOURCE, sandbox, { filename: 'Code.gs' });

  const parse = (out) => JSON.parse(out.text);
  return {
    drive,
    props,
    cache,
    logs,
    get: (parameter = {}) => parse(sandbox.doGet({ parameter })),
    post: (body, parameter = {}) => parse(sandbox.doPost({ parameter, postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } })),
    run: (fn) => sandbox[fn](),
  };
}
