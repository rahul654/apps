/**
 * Backend for https://rahul654.github.io/apps/admin/ (the admin page), the song list of
 * https://rahul654.github.io/apps/music/ and the content of https://rahul654.github.io/apps/portfolio/.
 * Contract: admin/apps-script/PROTOCOL.md.
 *
 * Setup (once):
 *   1. script.google.com → New project, name it "apps-admin". Replace Code.gs with this whole file.
 *   2. Project Settings → Script properties → add ADMIN_PASSWORD.
 *   3. Run ▶ setup and allow the permissions it asks for (Drive, external requests). It makes the
 *      private folder and logs its link.
 *   4. Deploy → New deployment → Web app; Execute as: Me; Who has access: Anyone. Put the /exec URL
 *      in admin/src/config.ts (ADMIN_URL) and music/src/config.ts (MUSIC_CATALOG_URL).
 * It runs as YOU, so it can write to your Drive while the people using the pages never sign in.
 * Editing THIS CODE needs Deploy → Manage deployments → edit → Version: New version.
 *
 * Documents: each is one JSON file in the private folder with its own revision counter, cache
 * entries and backups, described by an entry in DOCUMENTS below (music, portfolio). A new admin
 * tool adds an entry there plus a validator, and its actions to PROTOCOL.md.
 *
 * Script properties (all but ADMIN_PASSWORD are made by the script):
 *   ADMIN_PASSWORD         required. Changing it works at once and signs every device out.
 *   SIGNING_SECRET         made on first login; signs the 12-hour login tokens. Don't share it.
 *   FOLDER_ID              made by setup() / the first save: folder "apps-admin" in My Drive, NOT shared.
 *   BACKUPS_FOLDER_ID      made with it: its subfolder "backups".
 *   MUSIC_FILE_ID          made by the first song-list save: "music-catalog.json" in the folder.
 *   MUSIC_REVISION         +1 on every save or restore; 0 (or missing) = nothing saved yet.
 *   MUSIC_UPDATED_AT       ISO time of the last save or restore.
 *   MUSIC_SONGS            number of songs in the saved catalog (kept with each backup).
 *   PORTFOLIO_FILE_ID      made by the first portfolio save: "portfolio-content.json" in the folder.
 *   PORTFOLIO_REVISION     like MUSIC_REVISION, for the portfolio.
 *   PORTFOLIO_UPDATED_AT   like MUSIC_UPDATED_AT, for the portfolio.
 *   RESUME_FILE_ID         made by the first resume upload: "resume.pdf" in the folder; removed by a delete.
 *   RESUME_NAME            the shown file name of the current resume.
 *   RESUME_SIZE            its size in bytes.
 *   RESUME_UPDATED_AT      ISO time of its upload.
 *   DEVICES_HUB_URL        set by hand (optional): the My Devices hub's WebSocket address, e.g.
 *                          wss://<ngrok host>/fs/ui. Only handed to a logged-in admin page (devicesHub).
 * Change the documents through the admin page, not by editing the files in Drive: replies are
 * cached by revision, and a hand edit doesn't change the revision.
 *
 * Requests are POSTs with a JSON text body (text/plain, so browsers send them without a CORS
 * preflight, which Apps Script can't answer). Every reply has "ok"; failures have "error".
 * GET → {"ok":true,"service":"apps-admin","configured":<ADMIN_PASSWORD set>}.
 *   Anyone:
 *     {"action":"ping"}                    → {"ok":true}
 *     {"action":"login","password":"…"}    → {"ok":true,"token":"…","ttl":43200000}
 *                                            | wrong-password | locked | not-configured
 *     {"action":"check","token":"…"}       → {"ok":true,"ttl":<ms left>} | expired | changed | invalid
 *     {"action":"musicCatalog"}            → {"ok":true,"catalog":{…}|null,"revision":n,"updatedAt":"…"|null}
 *     {"action":"portfolioContent"}        → {"ok":true,"content":{…}|null,"revision":n,"updatedAt":"…"|null}
 *     {"action":"musicIndex"}              → {"ok":true,"revision":n,"updatedAt":"…"|null,"generatedAt":"…"|null,
 *                                             "categories":[{id,title,playlistId,count}]} ([] before the first save)
 *     {"action":"musicPage","category":"<id>","offset":0,"limit":30,"revision":n}
 *                                          → {"ok":true,"revision":n,"category":"<id>","offset":n,"total":n,"songs":[…]}
 *                                            | missing (no such category) | bad-request (offset not a whole number ≥ 0,
 *                                            limit not 1–50). offset defaults to 0, limit to 30; a stale "revision"
 *                                            still gets the current revision's page (the reply's revision says which).
 *     {"action":"portfolioResumeInfo"}     → {"ok":true,"resume":{name,size,updatedAt}|null}
 *     {"action":"portfolioResume"}         → {"ok":true,"resume":{name,size,updatedAt,data}|null}; data = base64 PDF
 *   With "token" (else "expired" | "changed" | "invalid"):
 *     {"action":"musicGet"}                → same as musicCatalog
 *     {"action":"musicSave","catalog":{…},"baseRevision":n}
 *                                          → {"ok":true,"revision":n,"updatedAt":"…"}
 *                                            | conflict (+ "revision": current) | invalid-catalog (+ "message")
 *                                            | too-large (over 5,000,000 characters)
 *     {"action":"musicHistory"}            → {"ok":true,"backups":[{id,name,revision,savedAt,songs}]} newest first
 *     {"action":"musicRestore","id":"<backup file id>","baseRevision":n}
 *                                          → like musicSave | missing
 *     {"action":"portfolioGet"}            → same as portfolioContent
 *     {"action":"portfolioSave","content":{…},"baseRevision":n}
 *                                          → {"ok":true,"revision":n,"updatedAt":"…"}
 *                                            | conflict (+ "revision": current) | invalid-content (+ "message")
 *                                            | too-large (over 1,000,000 characters)
 *     {"action":"portfolioHistory"}        → {"ok":true,"backups":[{id,name,revision,savedAt}]} newest first
 *     {"action":"portfolioRestore","id":"<backup file id>","baseRevision":n}
 *                                          → like portfolioSave | missing (also for another document's backup)
 *     {"action":"portfolioResumeUpload","name":"cv.pdf","data":"<base64 PDF>"}
 *                                          → {"ok":true,"resume":{name,size,updatedAt}}
 *                                            | invalid-file (+ "message": empty, not base64 or not a PDF)
 *                                            | too-large (over 5 MB decoded)
 *     {"action":"portfolioResumeDelete"}   → {"ok":true} (resume is null afterwards)
 *     {"action":"devicesHub"}              → {"ok":true,"url":"wss://…/fs/ui"} (DEVICES_HUB_URL)
 *                                            | not-configured (the property is empty or missing)
 *
 * Backups: before every overwrite the current file is copied into "backups" as
 * <prefix>-<its revision>-<yyyyMMdd-HHmmss, UTC>.json (music-catalog-…, portfolio-…) with
 * appProperties.kind = "music-backup" | "portfolio-backup". History and pruning are per document
 * (by kind, else by name prefix): each keeps its own newest 20, older ones go to the Drive Trash.
 * In a history, savedAt is when that revision was saved.
 *
 * Resume: one PDF, "resume.pdf" in the folder (the shown name is RESUME_NAME). Before every replace
 * or delete the current file is copied into "backups" as resume-<yyyyMMdd-HHmmss, UTC>.pdf with
 * appProperties.kind = "resume-backup"; the newest 5 are kept. They never count as music or
 * portfolio backups, and those never count as resume backups.
 */

var SESSION_MS = 12 * 60 * 60 * 1000; // 12 hours
var MAX_FAILS = 30; // wrong passwords allowed…
var FAIL_WINDOW_S = 600; // …within 10 minutes; then every login waits
var MAX_FAILS_VISITOR = 10; // the same per visitor, when the Cloudflare Worker says who is asking…
var MAX_FAILS_ALL = 300; // …and then this many from everyone together
var KEEP_BACKUPS = 20; // per document
var MAX_LIST_ITEMS = 50; // any list in the portfolio
var CACHE_CHUNK_CHARS = 30000; // CacheService holds ≤ 100 KB per key; 30,000 chars stay under it even at 3 bytes each
var CACHE_S = 21600; // 6 hours, CacheService's maximum
var FOLDER_NAME = 'apps-admin';
var BACKUPS_NAME = 'backups';
var JSON_TYPE = 'application/json';
var PAGE_LIMIT = 30; // musicPage default
var MAX_PAGE_LIMIT = 50;
var PDF_TYPE = 'application/pdf';
var RESUME_FILE_NAME = 'resume.pdf';
var RESUME_MAX_BYTES = 5 * 1024 * 1024;
var RESUME_NAME_CHARS = 120;
var RESUME_BACKUP_KIND = 'resume-backup';
var KEEP_RESUME_BACKUPS = 5;
var API = 'https://www.googleapis.com/drive/v3';
var UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

/**
 * The stored documents. Each entry has:
 *   key           cache key prefix ("<key>:<revision>:…") and the start of its admin actions:
 *                 <key>Get, <key>Save, <key>History, <key>Restore
 *   readAction    the public read action (no token)
 *   field         the request/reply field holding the data
 *   fileName      its file in the private folder
 *   props         script property prefix: <props>_FILE_ID, <props>_REVISION, <props>_UPDATED_AT
 *   backupKind    appProperties.kind of its backups
 *   backupPrefix  its backup names: <backupPrefix>-<revision>-<yyyyMMdd-HHmmss>.json
 *   maxChars      larger saves are refused with too-large
 *   parse         validator: returns a clean copy, or calls fail_(path, problem)
 *   root          the path parse starts at (for the "backup is not JSON" message)
 *   label         invalid-data messages read "<label> is invalid at <path>: <problem>"
 *   invalidError  error code for invalid data
 *   stat          null, or a number kept with each save, its backups and history entries:
 *                 {name (backup appProperty + history field), property (script property), count(data)}
 */
var DOCUMENTS = {
  music: {
    key: 'music',
    readAction: 'musicCatalog',
    field: 'catalog',
    fileName: 'music-catalog.json',
    props: 'MUSIC',
    backupKind: 'music-backup',
    backupPrefix: 'music-catalog',
    maxChars: 5000000,
    parse: parseCatalog_,
    root: 'catalog',
    label: 'Song data',
    invalidError: 'invalid-catalog',
    stat: { name: 'songs', property: 'MUSIC_SONGS', count: countSongs_ },
  },
  portfolio: {
    key: 'portfolio',
    readAction: 'portfolioContent',
    field: 'content',
    fileName: 'portfolio-content.json',
    props: 'PORTFOLIO',
    backupKind: 'portfolio-backup',
    backupPrefix: 'portfolio',
    maxChars: 1000000,
    parse: parsePortfolio_,
    root: 'content',
    label: 'Portfolio data',
    invalidError: 'invalid-content',
    stat: null,
  },
};

/** Run this once from the editor (Run ▶ setup): it asks for Drive permission and makes the private folder. */
function setup() {
  var ids = folders_();
  Logger.log('Folder (private): https://drive.google.com/drive/folders/' + ids.folder);
  Logger.log('Backups: https://drive.google.com/drive/folders/' + ids.backups);
  Logger.log(password_() ? 'ADMIN_PASSWORD is set.' : 'Add ADMIN_PASSWORD in Project Settings → Script properties.');
  Logger.log('Song list revision: ' + revision_(DOCUMENTS.music));
  Logger.log('Portfolio revision: ' + revision_(DOCUMENTS.portfolio));
}

function doGet(e) {
  if (!allowed_(e)) return json_({ ok: false, error: 'bad-request' });
  return json_({ ok: true, service: 'apps-admin', configured: Boolean(password_()) });
}

function doPost(e) {
  if (!allowed_(e)) return json_({ ok: false, error: 'bad-request' });
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return json_({ ok: false, error: 'bad-request' });
  }
  if (!req || typeof req !== 'object' || Array.isArray(req)) return json_({ ok: false, error: 'bad-request' });
  try {
    return json_(route_(req));
  } catch (err) {
    return json_({ ok: false, error: 'server', detail: String((err && err.message) || err).slice(0, 300) });
  }
}

function route_(req) {
  switch (req.action) {
    case 'ping':
      return { ok: true };
    case 'login':
      return login_(String(req.password || ''));
    case 'check':
      return check_(String(req.token || ''));
    case 'musicIndex':
      return musicIndex_();
    case 'musicPage':
      return musicPage_(req);
    case 'portfolioResumeInfo':
      return resumeInfo_();
    case 'portfolioResume':
      return resumeRead_();
  }
  var target = documentAction_(req.action);
  if (target && target.op === 'read') return read_(target.doc);
  var auth = check_(String(req.token || ''));
  if (!auth.ok) return auth;
  if (req.action === 'portfolioResumeUpload') return resumeUpload_(req.name, req.data);
  if (req.action === 'portfolioResumeDelete') return resumeDelete_();
  if (req.action === 'devicesHub') return devicesHub_();
  if (!target) return { ok: false, error: 'bad-request' };
  var doc = target.doc;
  switch (target.op) {
    case 'Get':
      return read_(doc);
    case 'Save':
      return save_(doc, req[doc.field], req.baseRevision);
    case 'History':
      return history_(doc);
    case 'Restore':
      return restore_(doc, String(req.id || ''), req.baseRevision);
  }
  return { ok: false, error: 'bad-request' };
}

var DOCUMENT_OPS = ['Get', 'Save', 'History', 'Restore'];

/** {doc, op} for a document action (op 'read' for the public read, else one of DOCUMENT_OPS), or null. */
function documentAction_(action) {
  if (typeof action !== 'string') return null;
  for (var name in DOCUMENTS) {
    var doc = DOCUMENTS[name];
    if (action === doc.readAction) return { doc: doc, op: 'read' };
    for (var i = 0; i < DOCUMENT_OPS.length; i++) if (action === doc.key + DOCUMENT_OPS[i]) return { doc: doc, op: DOCUMENT_OPS[i] };
  }
  return null;
}

/** The My Devices hub address (token only): kept out of the public page's code. */
function devicesHub_() {
  var url = String(PropertiesService.getScriptProperties().getProperty('DEVICES_HUB_URL') || '').trim();
  if (!url) return { ok: false, error: 'not-configured' };
  return { ok: true, url: url };
}

// ---------------------------------------------------------------- password and tokens
// Same scheme as gate/apps-script.gs and files/apps-script/Code.gs.
// Token = "<expiry ms>.<password version>.<HMAC>".

/**
 * True when the request may be answered. With the PROXY_KEY Script property set, only the
 * Cloudflare Worker in front of this script knows the key, so a direct call to the /exec URL gets
 * nothing. The Worker also sends a short hash of the visitor's address (never the address itself),
 * which lets wrong passwords be counted per visitor. Without the property anyone may call.
 */
var visitor_ = '';
function allowed_(e) {
  var key = PropertiesService.getScriptProperties().getProperty('PROXY_KEY');
  if (!key) return true;
  var params = (e && e.parameter) || {};
  if (!sameText_(String(params.k || ''), key)) return false;
  visitor_ = /^[0-9a-f]{16}$/.test(String(params.v || '')) ? String(params.v) : '';
  return true;
}

/** Wrong passwords counted under name: this visitor's own count, and everyone's together. */
function tooManyFails_(cache, name) {
  if (visitor_ && Number(cache.get(name + ':' + visitor_) || 0) >= MAX_FAILS_VISITOR) return true;
  return Number(cache.get(name) || 0) >= (visitor_ ? MAX_FAILS_ALL : MAX_FAILS);
}

function countFail_(cache, name) {
  var keys = visitor_ ? [name, name + ':' + visitor_] : [name];
  for (var i = 0; i < keys.length; i++) cache.put(keys[i], String(Number(cache.get(keys[i]) || 0) + 1), FAIL_WINDOW_S);
}

function clearFails_(cache, name) {
  cache.remove(name);
  if (visitor_) cache.remove(name + ':' + visitor_);
}

function login_(password) {
  var expected = password_();
  if (!expected) return { ok: false, error: 'not-configured' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var cache = CacheService.getScriptCache();
    if (tooManyFails_(cache, 'admin:fails')) return { ok: false, error: 'locked' };
    if (!sameText_(password, expected)) {
      countFail_(cache, 'admin:fails');
      return { ok: false, error: 'wrong-password' };
    }
    clearFails_(cache, 'admin:fails');
    var secret = secret_(true);
    var body = Date.now() + SESSION_MS + '.' + version_(secret, expected);
    return { ok: true, token: body + '.' + sign_(secret, body), ttl: SESSION_MS };
  } finally {
    lock.releaseLock();
  }
}

function check_(token) {
  var expected = password_();
  var secret = secret_(false);
  var parts = token.split('.');
  if (!expected || !secret || parts.length !== 3) return { ok: false, error: 'invalid' };
  var body = parts[0] + '.' + parts[1];
  if (!sameText_(parts[2], sign_(secret, body))) return { ok: false, error: 'invalid' };
  if (!sameText_(parts[1], version_(secret, expected))) return { ok: false, error: 'changed' };
  var left = Number(parts[0]) - Date.now();
  if (!(left > 0)) return { ok: false, error: 'expired' };
  return { ok: true, ttl: Math.min(left, SESSION_MS) };
}

function password_() {
  return PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD') || '';
}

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

function version_(secret, password) {
  return sign_(secret, 'password:' + password).slice(0, 16);
}

function sameText_(a, b) {
  a = String(a);
  b = String(b);
  var diff = a.length ^ b.length;
  for (var i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

// ---------------------------------------------------------------- folders

/** The private folder and its backups subfolder, made on first use. Never shared. */
function folders_() {
  var props = PropertiesService.getScriptProperties();
  var folder = props.getProperty('FOLDER_ID');
  var backups = props.getProperty('BACKUPS_FOLDER_ID');
  if (folder && backups) return { folder: folder, backups: backups };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    folder = props.getProperty('FOLDER_ID');
    if (!folder) {
      folder = DriveApp.createFolder(FOLDER_NAME).getId();
      props.setProperty('FOLDER_ID', folder);
    }
    backups = props.getProperty('BACKUPS_FOLDER_ID');
    if (!backups) {
      backups = DriveApp.getFolderById(folder).createFolder(BACKUPS_NAME).getId();
      props.setProperty('BACKUPS_FOLDER_ID', backups);
    }
    return { folder: folder, backups: backups };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- documents: read

function prop_(doc, name) {
  return doc.props + '_' + name;
}

function revision_(doc) {
  var n = Number(PropertiesService.getScriptProperties().getProperty(prop_(doc, 'REVISION')));
  return n > 0 ? Math.floor(n) : 0;
}

/** {ok, <doc.field>, revision, updatedAt}; the data and updatedAt are null (revision 0) before the first save. */
function read_(doc) {
  var props = PropertiesService.getScriptProperties();
  var revision = revision_(doc);
  var fileId = props.getProperty(prop_(doc, 'FILE_ID'));
  var reply = { ok: true };
  if (!revision || !fileId) {
    reply[doc.field] = null;
    reply.revision = 0;
    reply.updatedAt = null;
    return reply;
  }
  var text = cacheGet_(doc, revision);
  if (text === null) {
    var res = drive_('get', API + '/files/' + fileId + '?alt=media');
    if (res.code !== 200) throw new Error('Drive download failed (' + res.code + ')');
    text = res.text;
    cachePut_(doc, revision, text);
  }
  reply[doc.field] = JSON.parse(text);
  reply.revision = revision;
  reply.updatedAt = props.getProperty(prop_(doc, 'UPDATED_AT')) || null;
  return reply;
}

/** The saved text of this document and revision from CacheService, or null. Never throws. */
function cacheGet_(doc, revision) {
  try {
    var cache = CacheService.getScriptCache();
    var prefix = doc.key + ':' + revision + ':';
    var count = Number(cache.get(prefix + 'n'));
    if (!(count > 0)) return null;
    var keys = [];
    for (var i = 0; i < count; i++) keys.push(prefix + i);
    var parts = cache.getAll(keys);
    var text = '';
    for (var j = 0; j < count; j++) {
      if (typeof parts[keys[j]] !== 'string') return null;
      text += parts[keys[j]];
    }
    return text;
  } catch (err) {
    return null;
  }
}

/** Keeps the saved text in CacheService in small pieces. Best effort: a failure only means a Drive read next time. */
function cachePut_(doc, revision, text) {
  try {
    var prefix = doc.key + ':' + revision + ':';
    var values = {};
    var count = 0;
    for (var at = 0; at < text.length; at += CACHE_CHUNK_CHARS) values[prefix + count++] = text.slice(at, at + CACHE_CHUNK_CHARS);
    var cache = CacheService.getScriptCache();
    cache.putAll(values, CACHE_S);
    cache.put(prefix + 'n', String(count), CACHE_S); // written last: a reader never sees a count without its pieces
  } catch (err) {
    return;
  }
}

// ---------------------------------------------------------------- documents: save, history, restore

function save_(doc, data, baseRevision) {
  var text = JSON.stringify(data); // undefined when the body has no data; the check below reports it
  if (text !== undefined && text.length > doc.maxChars) return { ok: false, error: 'too-large' };
  var parsed = validate_(doc, data);
  if (!parsed.ok) return parsed;
  return write_(doc, parsed.data, baseRevision);
}

function restore_(doc, id, baseRevision) {
  var backups = PropertiesService.getScriptProperties().getProperty('BACKUPS_FOLDER_ID');
  if (!backups || !/^[\w-]+$/.test(id)) return { ok: false, error: 'missing' };
  var meta = drive_('get', API + '/files/' + id + '?fields=' + encodeURIComponent('id,name,parents,trashed,appProperties'));
  if (meta.code === 404) return { ok: false, error: 'missing' };
  if (meta.code !== 200) throw new Error('Drive get failed (' + meta.code + '): ' + meta.text.slice(0, 200));
  var f = JSON.parse(meta.text);
  if (f.trashed || !f.parents || f.parents.indexOf(backups) < 0 || !isBackupOf_(doc, f)) return { ok: false, error: 'missing' };
  var res = drive_('get', API + '/files/' + id + '?alt=media');
  if (res.code !== 200) throw new Error('Drive download failed (' + res.code + ')');
  var data;
  try {
    data = JSON.parse(res.text);
  } catch (err) {
    return { ok: false, error: doc.invalidError, message: doc.label + ' is invalid at ' + doc.root + ': the backup is not JSON' };
  }
  var parsed = validate_(doc, data);
  if (!parsed.ok) return parsed;
  return write_(doc, parsed.data, baseRevision);
}

/** Saves checked data as the document's next revision, backing up the current file first. */
function write_(doc, data, baseRevision) {
  var ids = folders_(); // before the save lock: folders_ takes the lock itself
  var text = JSON.stringify(data);
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var current = revision_(doc);
    if (typeof baseRevision !== 'number' || baseRevision !== current) return { ok: false, error: 'conflict', revision: current };
    var fileId = props.getProperty(prop_(doc, 'FILE_ID'));
    if (fileId && !backup_(doc, fileId, ids.backups, current)) fileId = ''; // the file is gone from Drive: start a new one
    if (fileId) {
      var res = drive_('patch', UPLOAD_API + '/files/' + fileId + '?uploadType=media&fields=id', {
        payload: Utilities.newBlob(text, JSON_TYPE).getBytes(),
        contentType: JSON_TYPE + '; charset=UTF-8',
      });
      if (res.code !== 200) throw new Error('Drive update failed (' + res.code + '): ' + res.text.slice(0, 200));
    } else {
      var bytes = Utilities.newBlob(text, JSON_TYPE).getBytes();
      fileId = createFile_({ name: doc.fileName, parents: [ids.folder], mimeType: JSON_TYPE }, bytes, JSON_TYPE + '; charset=UTF-8').id;
      props.setProperty(prop_(doc, 'FILE_ID'), fileId);
    }
    var revision = current + 1;
    var updatedAt = new Date().toISOString();
    var values = {};
    values[prop_(doc, 'REVISION')] = String(revision);
    values[prop_(doc, 'UPDATED_AT')] = updatedAt;
    if (doc.stat) values[doc.stat.property] = String(doc.stat.count(data));
    props.setProperties(values);
    cachePut_(doc, revision, text);
    prune_(doc, ids.backups);
    return { ok: true, revision: revision, updatedAt: updatedAt };
  } finally {
    lock.releaseLock();
  }
}

/** Copies the document's current file into backups. False when the file no longer exists. Call under the lock. */
function backup_(doc, fileId, backups, revision) {
  var props = PropertiesService.getScriptProperties();
  var stamp = stamp_();
  var app = { kind: doc.backupKind, revision: String(revision) };
  if (doc.stat) app[doc.stat.name] = String(props.getProperty(doc.stat.property) || '');
  app.savedAt = String(props.getProperty(prop_(doc, 'UPDATED_AT')) || '');
  var res = drive_('post', API + '/files/' + fileId + '/copy?fields=id', {
    json: { name: doc.backupPrefix + '-' + revision + '-' + stamp + '.json', parents: [backups], appProperties: app },
  });
  if (res.code === 404) return false;
  if (res.code !== 200) throw new Error('Drive backup failed (' + res.code + '): ' + res.text.slice(0, 200));
  return true;
}

/** Moves all but the document's newest KEEP_BACKUPS backups to the Trash. Best effort: the save already happened. */
function prune_(doc, backups) {
  try {
    var files = listBackups_(doc, backups);
    for (var i = KEEP_BACKUPS; i < files.length; i++) drive_('patch', API + '/files/' + files[i].id, { json: { trashed: true } });
  } catch (err) {
    return;
  }
}

/** True when a file in the backups folder is a copy of this document: by appProperties.kind, else by name. */
function isBackupOf_(doc, f) {
  var kind = f.appProperties && f.appProperties.kind;
  if (kind) return kind === doc.backupKind;
  return backupNameRevision_(doc, f.name) !== null;
}

/** The revision in a backup name of this document ("<prefix>-<revision>-…"), or null when the name isn't one. */
function backupNameRevision_(doc, name) {
  var prefix = doc.backupPrefix + '-';
  name = String(name || '');
  if (name.slice(0, prefix.length) !== prefix) return null;
  var m = /^(\d+)-/.exec(name.slice(prefix.length));
  return m ? Number(m[1]) : null;
}

/** yyyyMMdd-HHmmss of now, in UTC, for backup names. */
function stamp_() {
  return new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

/** This document's backups, newest first. */
function listBackups_(doc, backups) {
  return listBackupFolder_(backups).filter(function (f) {
    return isBackupOf_(doc, f);
  });
}

/** Every file in the backups folder (not trashed), newest first. */
function listBackupFolder_(backups) {
  var files = [];
  var pageToken = '';
  do {
    var url =
      API +
      '/files?q=' +
      encodeURIComponent("'" + backups + "' in parents and trashed = false") +
      '&fields=' +
      encodeURIComponent('nextPageToken,files(id,name,createdTime,appProperties)') +
      '&orderBy=' +
      encodeURIComponent('createdTime desc') +
      '&pageSize=1000' +
      (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
    var res = drive_('get', url);
    if (res.code !== 200) throw new Error('Drive list failed (' + res.code + '): ' + res.text.slice(0, 200));
    var body = JSON.parse(res.text);
    files = files.concat(body.files || []);
    pageToken = body.nextPageToken || '';
  } while (pageToken);
  return files;
}

function history_(doc) {
  var backups = PropertiesService.getScriptProperties().getProperty('BACKUPS_FOLDER_ID');
  if (!backups) return { ok: true, backups: [] };
  var list = listBackups_(doc, backups).map(function (f) {
    var app = f.appProperties || {};
    var entry = {
      id: f.id,
      name: f.name,
      revision: Number(app.revision || backupNameRevision_(doc, f.name) || 0) || 0,
      savedAt: app.savedAt || f.createdTime || '',
    };
    if (doc.stat) {
      var n = app[doc.stat.name];
      entry[doc.stat.name] = n === undefined || n === '' ? null : Number(n);
    }
    return { entry: entry, created: f.createdTime || '' };
  });
  list.sort(function (a, b) {
    if (a.created !== b.created) return a.created < b.created ? 1 : -1;
    return b.entry.revision - a.entry.revision;
  });
  return {
    ok: true,
    backups: list.map(function (b) {
      return b.entry;
    }),
  };
}

function countSongs_(catalog) {
  var n = 0;
  for (var i = 0; i < catalog.categories.length; i++) n += catalog.categories[i].songs.length;
  return n;
}

// ---------------------------------------------------------------- music pages
// Both come from read_(music): the same cached text as musicCatalog, no extra Drive read.

function musicIndex_() {
  var current = read_(DOCUMENTS.music);
  var catalog = current.catalog;
  return {
    ok: true,
    revision: current.revision,
    updatedAt: current.updatedAt,
    generatedAt: catalog ? catalog.generatedAt : null,
    categories: catalog
      ? catalog.categories.map(function (c) {
          return { id: c.id, title: c.title, playlistId: c.playlistId, count: c.songs.length };
        })
      : [],
  };
}

/** The request's whole number field, its default when absent, or null when it isn't a whole number in min..max. */
function pageNumber_(value, fallback, min, max) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !isFinite(value) || Math.floor(value) !== value || value < min || value > max) return null;
  return value;
}

function musicPage_(req) {
  var offset = pageNumber_(req.offset, 0, 0, Number.MAX_SAFE_INTEGER);
  var limit = pageNumber_(req.limit, PAGE_LIMIT, 1, MAX_PAGE_LIMIT);
  if (offset === null || limit === null || typeof req.category !== 'string') return { ok: false, error: 'bad-request' };
  var current = read_(DOCUMENTS.music);
  var categories = current.catalog ? current.catalog.categories : [];
  for (var i = 0; i < categories.length; i++) {
    if (categories[i].id !== req.category) continue;
    var songs = categories[i].songs;
    return { ok: true, revision: current.revision, category: req.category, offset: offset, total: songs.length, songs: songs.slice(offset, offset + limit) };
  }
  return { ok: false, error: 'missing' };
}

// ---------------------------------------------------------------- resume (one PDF)

/** {name, size, updatedAt} of the current resume, or null. */
function resumeMeta_() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('RESUME_FILE_ID')) return null;
  return {
    name: props.getProperty('RESUME_NAME') || RESUME_FILE_NAME,
    size: Number(props.getProperty('RESUME_SIZE')) || 0,
    updatedAt: props.getProperty('RESUME_UPDATED_AT') || null,
  };
}

function resumeInfo_() {
  return { ok: true, resume: resumeMeta_() };
}

function resumeRead_() {
  var meta = resumeMeta_();
  if (!meta) return { ok: true, resume: null };
  var fileId = PropertiesService.getScriptProperties().getProperty('RESUME_FILE_ID');
  var res = drive_('get', API + '/files/' + fileId + '?alt=media', { binary: true });
  if (res.code === 404) return { ok: true, resume: null };
  if (res.code !== 200) throw new Error('Drive download failed (' + res.code + ')');
  meta.data = Utilities.base64Encode(res.bytes);
  return { ok: true, resume: meta };
}

/** The shown name: no folders, control or direction characters, at most RESUME_NAME_CHARS, ending in .pdf. */
function resumeName_(name) {
  var parts = String(typeof name === 'string' ? name : '').split(/[\\/]/);
  var clean = parts[parts.length - 1].replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '').trim();
  var base = /\.pdf$/i.test(clean) ? clean.slice(0, -4) : clean;
  base = base.replace(/^[.\s]+/, '').slice(0, RESUME_NAME_CHARS - 4).trim();
  return base ? base + '.pdf' : RESUME_FILE_NAME;
}

/** Decoded PDF bytes, or an error reply. */
function resumeBytes_(data) {
  if (typeof data !== 'string') return { error: { ok: false, error: 'invalid-file', message: 'No file data was sent.' } };
  var text = data.replace(/^data:[^,]*;base64,/, '').replace(/\s+/g, '');
  if (!text) return { error: { ok: false, error: 'invalid-file', message: 'The file is empty.' } };
  if (text.length > Math.ceil(RESUME_MAX_BYTES / 3) * 4) return { error: { ok: false, error: 'too-large' } };
  var bytes;
  try {
    bytes = Utilities.base64Decode(text);
  } catch (err) {
    return { error: { ok: false, error: 'invalid-file', message: 'The file data is not valid base64.' } };
  }
  if (!bytes || bytes.length === 0) return { error: { ok: false, error: 'invalid-file', message: 'The file is empty.' } };
  if (bytes.length > RESUME_MAX_BYTES) return { error: { ok: false, error: 'too-large' } };
  var magic = [37, 80, 68, 70, 45]; // "%PDF-"
  for (var i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic[i]) return { error: { ok: false, error: 'invalid-file', message: 'The file is not a PDF (a PDF starts with %PDF-).' } };
  }
  return { bytes: bytes };
}

function resumeUpload_(name, data) {
  var decoded = resumeBytes_(data);
  if (decoded.error) return decoded.error;
  var bytes = decoded.bytes;
  var shown = resumeName_(name);
  var ids = folders_(); // before the lock: folders_ takes the lock itself
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var fileId = props.getProperty('RESUME_FILE_ID');
    if (fileId && !backupResume_(fileId, ids.backups)) fileId = ''; // the file is gone from Drive: start a new one
    if (fileId) {
      var res = drive_('patch', UPLOAD_API + '/files/' + fileId + '?uploadType=media&fields=id', { payload: bytes, contentType: PDF_TYPE });
      if (res.code !== 200) throw new Error('Drive update failed (' + res.code + '): ' + res.text.slice(0, 200));
    } else {
      fileId = createFile_({ name: RESUME_FILE_NAME, parents: [ids.folder], mimeType: PDF_TYPE }, bytes, PDF_TYPE).id;
    }
    var updatedAt = new Date().toISOString();
    props.setProperties({ RESUME_FILE_ID: fileId, RESUME_NAME: shown, RESUME_SIZE: String(bytes.length), RESUME_UPDATED_AT: updatedAt });
    pruneResumes_(ids.backups);
    return { ok: true, resume: { name: shown, size: bytes.length, updatedAt: updatedAt } };
  } finally {
    lock.releaseLock();
  }
}

function resumeDelete_() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('RESUME_FILE_ID')) return { ok: true };
  var ids = folders_();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var fileId = props.getProperty('RESUME_FILE_ID');
    if (!fileId) return { ok: true };
    if (backupResume_(fileId, ids.backups)) {
      var res = drive_('patch', API + '/files/' + fileId, { json: { trashed: true } });
      if (res.code !== 200 && res.code !== 404) throw new Error('Drive delete failed (' + res.code + '): ' + res.text.slice(0, 200));
    }
    ['RESUME_FILE_ID', 'RESUME_NAME', 'RESUME_SIZE', 'RESUME_UPDATED_AT'].forEach(function (k) {
      props.deleteProperty(k);
    });
    pruneResumes_(ids.backups);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/** Copies the current resume into backups. False when the file no longer exists. Call under the lock. */
function backupResume_(fileId, backups) {
  var props = PropertiesService.getScriptProperties();
  var app = {
    kind: RESUME_BACKUP_KIND,
    name: String(props.getProperty('RESUME_NAME') || ''),
    savedAt: String(props.getProperty('RESUME_UPDATED_AT') || ''),
  };
  var res = drive_('post', API + '/files/' + fileId + '/copy?fields=id', {
    json: { name: 'resume-' + stamp_() + '.pdf', parents: [backups], appProperties: app },
  });
  if (res.code === 404) return false;
  if (res.code !== 200) throw new Error('Drive backup failed (' + res.code + '): ' + res.text.slice(0, 200));
  return true;
}

/** True for a resume backup: by appProperties.kind, else by its name. */
function isResumeBackup_(f) {
  var kind = f.appProperties && f.appProperties.kind;
  if (kind) return kind === RESUME_BACKUP_KIND;
  return /^resume-\d{8}-\d{6}\.pdf$/.test(String(f.name || ''));
}

/** Moves all but the newest KEEP_RESUME_BACKUPS resume backups to the Trash. Best effort. */
function pruneResumes_(backups) {
  try {
    var files = listBackupFolder_(backups).filter(isResumeBackup_);
    for (var i = KEEP_RESUME_BACKUPS; i < files.length; i++) drive_('patch', API + '/files/' + files[i].id, { json: { trashed: true } });
  } catch (err) {
    return;
  }
}

// ---------------------------------------------------------------- validation helpers
// A validator (doc.parse) returns a clean copy with only the known keys, or calls fail_(path, problem).
// validate_ turns that into {ok:false, error: doc.invalidError, message: "<label> is invalid at <path>: <problem>"}.

function InvalidData_(path, problem) {
  this.path = path;
  this.problem = problem;
}

function fail_(path, problem) {
  throw new InvalidData_(path, problem);
}

function validate_(doc, input) {
  try {
    return { ok: true, data: doc.parse(input) };
  } catch (err) {
    if (err instanceof InvalidData_) return { ok: false, error: doc.invalidError, message: doc.label + ' is invalid at ' + err.path + ': ' + err.problem };
    throw err;
  }
}

function obj_(v, path) {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail_(path, 'expected an object');
  return v;
}

function str_(o, key, path, nonEmpty) {
  var v = o[key];
  if (typeof v !== 'string') fail_(path + '.' + key, 'expected a string, got ' + describe_(v));
  if (nonEmpty && v.trim() === '') fail_(path + '.' + key, 'must not be empty');
  return v;
}

function num_(o, key, path) {
  var v = o[key];
  if (typeof v !== 'number' || !isFinite(v)) fail_(path + '.' + key, 'expected a number, got ' + describe_(v));
  return v;
}

function bool_(o, key, path) {
  var v = o[key];
  if (typeof v !== 'boolean') fail_(path + '.' + key, 'expected true/false, got ' + describe_(v));
  return v;
}

function arr_(o, key, path) {
  var v = o[key];
  if (!Array.isArray(v)) fail_(path + '.' + key, 'expected an array, got ' + describe_(v));
  return v;
}

function describe_(v) {
  if (v === undefined) return 'nothing (missing)';
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'an array';
  if (typeof v === 'string') return '"' + (v.length > 40 ? v.slice(0, 40) + '…' : v) + '"';
  return typeof v === 'object' ? 'an object' : String(v);
}

// ---------------------------------------------------------------- catalog check
// Same rules and wording as parseCatalog in music/src/lib/catalog.ts, plus source "manual".

var VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
var CATEGORY_ID_RE = /^[A-Za-z0-9_-]+$/;

function isWhole_(n) {
  return Math.floor(n) === n;
}

function parseSegment_(v, path, rank, duration) {
  var o = obj_(v, path);
  var r = num_(o, 'rank', path);
  if (r !== rank) fail_(path + '.rank', 'expected ' + rank + ' (ranks run 1..n in order), got ' + r);
  var start = num_(o, 'start', path);
  var end = num_(o, 'end', path);
  if (!isWhole_(start) || start < 0) fail_(path + '.start', 'expected whole seconds ≥ 0, got ' + start);
  if (!isWhole_(end)) fail_(path + '.end', 'expected whole seconds, got ' + end);
  if (end <= start) fail_(path + '.end', 'must be after start (start ' + start + ', end ' + end + ')');
  if (end > duration) fail_(path + '.end', "is past the song's duration (end " + end + ', duration ' + duration + ')');
  var score = num_(o, 'score', path);
  if (score < 0 || score > 1) fail_(path + '.score', 'expected 0..1, got ' + score);
  var seg = { rank: r, start: start, end: end, score: score };
  if (o.edited !== undefined) {
    if (typeof o.edited !== 'boolean') fail_(path + '.edited', 'expected true/false, got ' + describe_(o.edited));
    seg.edited = o.edited;
  }
  return seg;
}

function parseSong_(v, path) {
  var o = obj_(v, path);
  var videoId = str_(o, 'videoId', path);
  if (!VIDEO_ID_RE.test(videoId)) fail_(path + '.videoId', 'expected an 11-character YouTube id, got "' + videoId + '"');
  var title = str_(o, 'title', path);
  var name = str_(o, 'name', path, true);
  var artist = str_(o, 'artist', path);
  var duration = num_(o, 'duration', path);
  if (duration <= 0) fail_(path + '.duration', 'expected seconds > 0, got ' + duration);
  var source = o.source;
  if (source !== 'heatmap' && source !== 'fallback' && source !== 'manual') {
    fail_(path + '.source', 'expected "heatmap", "fallback" or "manual", got ' + describe_(source));
  }
  var heatmap = arr_(o, 'heatmap', path).map(function (h, i) {
    if (typeof h !== 'number' || !isFinite(h) || h < 0 || h > 1) fail_(path + '.heatmap[' + i + ']', 'expected a number 0..1, got ' + describe_(h));
    return h;
  });
  if (source !== 'heatmap' && heatmap.length > 0) fail_(path + '.heatmap', 'must be empty for a "' + source + '" song');
  var rawSegments = arr_(o, 'segments', path);
  if (rawSegments.length === 0) fail_(path + '.segments', 'must have at least one segment');
  var segments = rawSegments.map(function (s, i) {
    return parseSegment_(s, path + '.segments[' + i + ']', i + 1, duration);
  });
  return { videoId: videoId, title: title, name: name, artist: artist, duration: duration, source: source, heatmap: heatmap, segments: segments };
}

function parseCategory_(v, path) {
  var o = obj_(v, path);
  var id = str_(o, 'id', path, true);
  if (!CATEGORY_ID_RE.test(id)) fail_(path + '.id', 'must be URL-safe (letters, digits, - and _), got "' + id + '"');
  var title = str_(o, 'title', path, true);
  var playlistId = str_(o, 'playlistId', path);
  var songs = arr_(o, 'songs', path).map(function (s, i) {
    return parseSong_(s, path + '.songs[' + i + ']');
  });
  return { id: id, title: title, playlistId: playlistId, songs: songs };
}

function parseCatalog_(input) {
  var o = obj_(input, 'catalog');
  if (o.version !== 1) fail_('catalog.version', 'expected 1, got ' + describe_(o.version));
  var generatedAt = str_(o, 'generatedAt', 'catalog');
  var categories = arr_(o, 'categories', 'catalog').map(function (c, i) {
    return parseCategory_(c, 'catalog.categories[' + i + ']');
  });
  var seen = {};
  categories.forEach(function (c, i) {
    if (Object.prototype.hasOwnProperty.call(seen, c.id)) fail_('catalog.categories[' + i + '].id', '"' + c.id + '" is used by another category');
    seen[c.id] = true;
  });
  return { version: 1, generatedAt: generatedAt, categories: categories };
}

// ---------------------------------------------------------------- portfolio check
// Rules: PROTOCOL.md "Portfolio content format (version 1)" and "Portfolio format additions" (optional keys,
// filled with their defaults when missing). Returns a clean copy with only the known keys, or fails with
// "Portfolio data is invalid at content.<path>: <problem>" (error invalid-content).

var SKILL_ICON_RE = /^(Di|Si|Tb)[A-Za-z0-9]+$/;
var SOCIAL_ICON_RE = /^(Ai|Fa)[A-Za-z0-9]+$/;
var LINK_RE = /^https?:\/\//;
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var MAX_HIGHLIGHTS = 6;
var MAX_HIGHLIGHT_VALUE = 16;
var MAX_HIGHLIGHT_LABEL = 80;
var MAX_EXPERIENCE = 20;
var MAX_POINTS = 12;

function text_(v, path) {
  if (typeof v !== 'string') fail_(path, 'expected a string, got ' + describe_(v));
  return v;
}

/** o[key] as an array of at most MAX_LIST_ITEMS items, each checked by each(value, itemPath). */
function list_(o, key, path, each) {
  var items = arr_(o, key, path);
  if (items.length > MAX_LIST_ITEMS) fail_(path + '.' + key, 'expected at most ' + MAX_LIST_ITEMS + ' items, got ' + items.length);
  return items.map(function (v, i) {
    return each(v, path + '.' + key + '[' + i + ']');
  });
}

/** Like list_, but at most max items. */
function shortList_(o, key, path, max, each) {
  var items = arr_(o, key, path);
  if (items.length > max) fail_(path + '.' + key, 'expected at most ' + max + ' items, got ' + items.length);
  return items.map(function (v, i) {
    return each(v, path + '.' + key + '[' + i + ']');
  });
}

/** str_ with nonEmpty, and at most max characters. */
function shortStr_(o, key, path, max) {
  var v = str_(o, key, path, true);
  if (v.length > max) fail_(path + '.' + key, 'expected at most ' + max + ' characters, got ' + v.length);
  return v;
}

function link_(o, key, path) {
  var v = str_(o, key, path);
  if (v !== '' && !LINK_RE.test(v)) fail_(path + '.' + key, 'expected a link starting with http:// or https:// (or empty), got ' + describe_(v));
  return v;
}

function skillIcons_(o, key, path) {
  return list_(o, key, path, function (v, itemPath) {
    var name = text_(v, itemPath);
    if (!SKILL_ICON_RE.test(name)) fail_(itemPath, 'expected a react-icons name starting with Di, Si or Tb, got ' + describe_(name));
    return name;
  });
}

function parseSocial_(v, path) {
  var o = obj_(v, path);
  var socialLink = link_(o, 'socialLink', path);
  var icon = str_(o, 'socialIconType', path);
  if (!SOCIAL_ICON_RE.test(icon)) fail_(path + '.socialIconType', 'expected a react-icons name starting with Ai or Fa, got ' + describe_(icon));
  return { socialLink: socialLink, socialIconType: icon };
}

function parseProject_(v, path) {
  var o = obj_(v, path);
  var project = {};
  project.title = str_(o, 'title', path, true);
  project.description = str_(o, 'description', path);
  project.githubLink = link_(o, 'githubLink', path);
  project.demoLink = link_(o, 'demoLink', path);
  project.image = link_(o, 'image', path);
  return project;
}

function parseHighlight_(v, path) {
  var o = obj_(v, path);
  return { value: shortStr_(o, 'value', path, MAX_HIGHLIGHT_VALUE), label: shortStr_(o, 'label', path, MAX_HIGHLIGHT_LABEL) };
}

function parseExperience_(v, path) {
  var o = obj_(v, path);
  var job = {};
  job.role = str_(o, 'role', path, true);
  job.company = str_(o, 'company', path, true);
  job.period = str_(o, 'period', path);
  job.location = str_(o, 'location', path);
  job.summary = str_(o, 'summary', path);
  job.points = shortList_(o, 'points', path, MAX_POINTS, text_);
  return job;
}

function email_(o, key, path) {
  var v = str_(o, key, path);
  if (v !== '' && !EMAIL_RE.test(v)) fail_(path + '.' + key, 'expected an e-mail address like name@example.com (or empty), got ' + describe_(v));
  return v;
}

/** Keys added after version 1 shipped (PROTOCOL.md "Portfolio format additions"): missing = fallback. */
function optional_(o, key, fallback, parse) {
  return o[key] === undefined ? fallback : parse();
}

function parsePortfolio_(input) {
  var root = 'content';
  var o = obj_(input, root);
  if (o.version !== 1) fail_(root + '.version', 'expected 1, got ' + describe_(o.version));
  var out = { version: 1 };
  out.updatedAt = str_(o, 'updatedAt', root);
  out.documentTitle = str_(o, 'documentTitle', root, true);
  out.headline = optional_(o, 'headline', '', function () {
    return str_(o, 'headline', root);
  });
  out.titles = list_(o, 'titles', root, text_);
  var hasTitle = out.titles.some(function (t) {
    return t.trim() !== '';
  });
  if (!hasTitle) fail_(root + '.titles', 'needs at least one non-empty line');
  out.highlights = optional_(o, 'highlights', [], function () {
    return shortList_(o, 'highlights', root, MAX_HIGHLIGHTS, parseHighlight_);
  });

  var home2 = obj_(o.home2, root + '.home2');
  out.home2 = { detailsAboutMe: list_(home2, 'detailsAboutMe', root + '.home2', text_) };

  var aboutPath = root + '.aboutCard';
  var about = obj_(o.aboutCard, aboutPath);
  out.aboutCard = {};
  out.aboutCard.name = str_(about, 'name', aboutPath);
  out.aboutCard.fullname = str_(about, 'fullname', aboutPath);
  out.aboutCard.location = str_(about, 'location', aboutPath);
  out.aboutCard.employment = str_(about, 'employment', aboutPath);
  out.aboutCard.education = str_(about, 'education', aboutPath);
  out.aboutCard.hobbieslist = list_(about, 'hobbieslist', aboutPath, text_);
  out.aboutCard.quote = str_(about, 'quote', aboutPath);
  out.experience = optional_(o, 'experience', [], function () {
    return shortList_(o, 'experience', root, MAX_EXPERIENCE, parseExperience_);
  });

  out.skillsetIconName = skillIcons_(o, 'skillsetIconName', root);
  out.toolsSkillsetIconName = skillIcons_(o, 'toolsSkillsetIconName', root);
  out.githubUserName = str_(o, 'githubUserName', root);
  out.showGithubProfile = bool_(o, 'showGithubProfile', root);
  out.githubProfile = link_(o, 'githubProfile', root);
  out.email = optional_(o, 'email', '', function () {
    return email_(o, 'email', root);
  });

  var footerPath = root + '.footer';
  var footer = obj_(o.footer, footerPath);
  out.footer = {};
  out.footer.footerText = str_(footer, 'footerText', footerPath);
  out.footer.copyrightText = str_(footer, 'copyrightText', footerPath);
  out.footer.footerSocialDetails = list_(footer, 'footerSocialDetails', footerPath, parseSocial_);

  out.projects = list_(o, 'projects', root, parseProject_);
  return out;
}

// ---------------------------------------------------------------- helpers

/** One-request upload (metadata + content bytes of type partType) for a new file. Not shared with anyone. */
function createFile_(meta, bytes, partType) {
  var boundary = 'apps-admin-' + Utilities.getUuid();
  var head =
    '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n' +
    '--' + boundary + '\r\nContent-Type: ' + partType + '\r\n\r\n';
  var tail = '\r\n--' + boundary + '--';
  var contentType = 'multipart/related; boundary=' + boundary;
  var body = Utilities.newBlob(head).getBytes().concat(bytes, Utilities.newBlob(tail).getBytes());
  var res = drive_('post', UPLOAD_API + '/files?uploadType=multipart&fields=id', {
    payload: body,
    contentType: contentType,
  });
  if (res.code !== 200) throw new Error('Drive create failed (' + res.code + '): ' + res.text.slice(0, 200));
  return JSON.parse(res.text);
}

/**
 * Calls the Drive REST API as the script's owner. Never throws for HTTP errors.
 * {code, text}; with opts.binary a 200 reply gives {code, bytes} (the raw body) instead of text.
 */
function drive_(method, url, opts) {
  opts = opts || {};
  var headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  for (var k in opts.headers || {}) headers[k] = opts.headers[k];
  var params = { method: method, headers: headers, muteHttpExceptions: true, followRedirects: false };
  if (opts.json !== undefined) {
    params.contentType = 'application/json; charset=UTF-8';
    params.payload = JSON.stringify(opts.json);
  } else if (opts.payload !== undefined) {
    params.payload = opts.payload;
    if (opts.contentType) params.contentType = opts.contentType;
  }
  var res = UrlFetchApp.fetch(url, params);
  var code = res.getResponseCode();
  if (opts.binary && code === 200) return { code: code, bytes: res.getContent() };
  return { code: code, text: res.getContentText('UTF-8') };
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
