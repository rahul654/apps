// Tests for Code.gs, run in Node through runtime.mjs (fake Apps Script services + fake Drive).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FakeDrive, loadAdminScript } from './runtime.mjs';

const HOUR = 3_600_000;
const SESSION = 12 * HOUR;
const PASSWORD = 'admin-pass';
const REAL_CATALOG = join(import.meta.dirname, '..', '..', 'music', 'src', 'data', 'catalog.json');

function setup(options = {}) {
  const gs = loadAdminScript({ password: PASSWORD, ...options });
  const { token } = gs.post({ action: 'login', password: PASSWORD });
  const call = (body) => gs.post({ token, ...body });
  return { gs, token, call };
}

const song = (over = {}) => ({
  videoId: 'abcdefghijk',
  title: 'Some Song (Official Video)',
  name: 'Some Song',
  artist: 'Someone',
  duration: 200,
  source: 'heatmap',
  heatmap: [1, 0.5, 0.75],
  segments: [
    { rank: 1, start: 40, end: 70, score: 1 },
    { rank: 2, start: 100, end: 130, score: 0.8, edited: true },
  ],
  ...over,
});

const catalog = (songs = [song()], over = {}) => ({
  version: 1,
  generatedAt: '2026-12-10',
  categories: [{ id: 'hindi', title: 'Hindi', playlistId: 'PL123', songs }],
  ...over,
});

const clone = (v) => JSON.parse(JSON.stringify(v));
const folders = (gs) => ({ folder: gs.props.get('FOLDER_ID'), backups: gs.props.get('BACKUPS_FOLDER_ID') });

describe('GET and setup()', () => {
  it('GET says whether ADMIN_PASSWORD is set', () => {
    expect(loadAdminScript({ password: PASSWORD }).get()).toEqual({ ok: true, service: 'apps-admin', configured: true });
    expect(loadAdminScript().get()).toEqual({ ok: true, service: 'apps-admin', configured: false });
  });

  it('setup() makes one private folder with a backups subfolder and logs the link', () => {
    const gs = loadAdminScript();
    gs.run('setup');
    const { folder, backups } = folders(gs);
    expect(folder).toBeTruthy();
    expect(gs.drive.files.get(folder)).toMatchObject({ name: 'apps-admin', sharing: undefined, permissions: [] });
    expect(gs.drive.files.get(backups)).toMatchObject({ name: 'backups', parents: [folder], sharing: undefined });
    gs.run('setup');
    expect(folders(gs)).toEqual({ folder, backups });
    expect([...gs.drive.files.values()].filter((f) => f.mimeType.endsWith('folder'))).toHaveLength(2);
    expect(gs.logs.join('\n')).toContain(`folders/${folder}`);
    expect(gs.logs.join('\n')).toContain('Add ADMIN_PASSWORD');
  });

  it('ping works without a token; bad JSON and unknown actions are bad requests', () => {
    const { gs, call } = setup();
    expect(gs.post({ action: 'ping' })).toEqual({ ok: true });
    expect(gs.post('not json')).toEqual({ ok: false, error: 'bad-request' });
    expect(gs.post('[1]')).toEqual({ ok: false, error: 'bad-request' });
    expect(call({ action: 'nope' })).toEqual({ ok: false, error: 'bad-request' });
  });
});

describe('login and tokens', () => {
  it('right password gives a 12-hour token; wrong ones are refused; tokens expire', () => {
    const clock = { now: 1_700_000_000_000 };
    const gs = loadAdminScript({ password: PASSWORD, clock });
    expect(gs.post({ action: 'login', password: 'nope' })).toEqual({ ok: false, error: 'wrong-password' });
    const res = gs.post({ action: 'login', password: PASSWORD });
    expect(res).toMatchObject({ ok: true, ttl: SESSION });
    expect(res.token).not.toContain(PASSWORD);
    expect(gs.post({ action: 'check', token: res.token })).toEqual({ ok: true, ttl: SESSION });
    clock.now += SESSION;
    expect(gs.post({ action: 'check', token: res.token })).toEqual({ ok: false, error: 'expired' });
    expect(gs.post({ action: 'musicGet', token: res.token })).toEqual({ ok: false, error: 'expired' });
  });

  it('no password set → not-configured', () => {
    expect(loadAdminScript().post({ action: 'login', password: 'x' })).toEqual({ ok: false, error: 'not-configured' });
  });

  it('locks every login after 30 wrong passwords for 10 minutes', () => {
    const clock = { now: 1_700_000_000_000 };
    const gs = loadAdminScript({ password: PASSWORD, clock });
    for (let i = 0; i < 30; i++) expect(gs.post({ action: 'login', password: 'wrong' }).error).toBe('wrong-password');
    expect(gs.post({ action: 'login', password: PASSWORD })).toEqual({ ok: false, error: 'locked' });
    clock.now += 601_000;
    expect(gs.post({ action: 'login', password: PASSWORD }).ok).toBe(true);
  });

  it('changing ADMIN_PASSWORD ends every token', () => {
    const { gs, token } = setup();
    gs.props.set('ADMIN_PASSWORD', 'new-pass');
    expect(gs.post({ action: 'check', token })).toEqual({ ok: false, error: 'changed' });
    expect(gs.post({ token, action: 'musicSave', catalog: catalog(), baseRevision: 0 })).toEqual({ ok: false, error: 'changed' });
  });

  it('a tampered token is invalid', () => {
    const { gs, token } = setup();
    const [exp, version, sig] = token.split('.');
    const later = `${Number(exp) + SESSION}.${version}.${sig}`;
    expect(gs.post({ action: 'check', token: later })).toEqual({ ok: false, error: 'invalid' });
    expect(gs.post({ action: 'check', token: `${exp}.${version}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}` }).error).toBe('invalid');
  });

  it('every admin action needs a valid token', () => {
    const gs = loadAdminScript({ password: PASSWORD });
    gs.post({ action: 'login', password: PASSWORD });
    for (const action of ['musicGet', 'musicSave', 'musicHistory', 'musicRestore']) {
      expect(gs.post({ action }), action).toEqual({ ok: false, error: 'invalid' });
      expect(gs.post({ action, token: '1.2.3' }), action).toEqual({ ok: false, error: 'invalid' });
    }
    expect(gs.props.has('MUSIC_FILE_ID')).toBe(false);
  });
});

describe('musicCatalog and musicSave', () => {
  it('before the first save: catalog null, revision 0, no folder made', () => {
    const { gs, call } = setup();
    expect(gs.post({ action: 'musicCatalog' })).toEqual({ ok: true, catalog: null, revision: 0, updatedAt: null });
    expect(call({ action: 'musicGet' })).toEqual({ ok: true, catalog: null, revision: 0, updatedAt: null });
    expect(gs.props.has('FOLDER_ID')).toBe(false);
  });

  it('first save creates music-catalog.json in the private folder as revision 1', () => {
    const clock = { now: Date.UTC(2026, 11, 10, 9, 30, 0) };
    const { gs, call } = setup({ clock });
    const data = catalog();
    expect(call({ action: 'musicSave', catalog: data, baseRevision: 0 })).toEqual({ ok: true, revision: 1, updatedAt: '2026-12-10T09:30:00.000Z' });
    const { folder } = folders(gs);
    const file = gs.drive.files.get(gs.props.get('MUSIC_FILE_ID'));
    expect(file).toMatchObject({ name: 'music-catalog.json', mimeType: 'application/json', parents: [folder] });
    expect(file.content.toString('utf8')).toBe(JSON.stringify(data)); // compact, no pretty-print
    for (const f of gs.drive.files.values()) {
      expect(f.permissions, f.name).toEqual([]);
      expect(f.sharing, f.name).toBeUndefined();
    }
    expect(gs.drive.calls.some((c) => c.url.includes('/permissions'))).toBe(false);
    const read = { ok: true, catalog: data, revision: 1, updatedAt: '2026-12-10T09:30:00.000Z' };
    expect(gs.post({ action: 'musicCatalog' })).toEqual(read);
    expect(call({ action: 'musicGet' })).toEqual(read);
    expect(call({ action: 'musicHistory' })).toEqual({ ok: true, backups: [] });
  });

  it('a stale baseRevision is a conflict and changes nothing', () => {
    const { gs, call } = setup();
    expect(call({ action: 'musicSave', catalog: catalog(), baseRevision: 0 }).revision).toBe(1);
    const other = catalog([song({ name: 'Other' })]);
    expect(call({ action: 'musicSave', catalog: other, baseRevision: 0 })).toEqual({ ok: false, error: 'conflict', revision: 1 });
    expect(call({ action: 'musicSave', catalog: other })).toEqual({ ok: false, error: 'conflict', revision: 1 });
    expect(call({ action: 'musicSave', catalog: other, baseRevision: '1' })).toEqual({ ok: false, error: 'conflict', revision: 1 });
    expect(gs.post({ action: 'musicCatalog' }).catalog).toEqual(catalog());
    expect(call({ action: 'musicSave', catalog: other, baseRevision: 1 })).toMatchObject({ ok: true, revision: 2 });
    expect(gs.post({ action: 'musicCatalog' })).toMatchObject({ catalog: other, revision: 2 });
  });

  it('serves reads from the cache by revision, and from Drive when the cache is empty', () => {
    const { gs, call } = setup();
    call({ action: 'musicSave', catalog: catalog(), baseRevision: 0 });
    const before = gs.drive.calls.length;
    expect(gs.post({ action: 'musicCatalog' }).catalog).toEqual(catalog());
    expect(gs.drive.calls.length).toBe(before);
    gs.cache.clear();
    expect(gs.post({ action: 'musicCatalog' }).catalog).toEqual(catalog());
    expect(gs.drive.calls.length).toBe(before + 1);
    expect(gs.post({ action: 'musicCatalog' }).catalog).toEqual(catalog());
    expect(gs.drive.calls.length).toBe(before + 1);
  });

  it('accepts source "manual" with an empty heatmap and keeps "edited"', () => {
    const { gs, call } = setup();
    const data = catalog([song({ source: 'manual', heatmap: [] }), song({ videoId: 'zyxwvutsrq_', source: 'fallback', heatmap: [] })]);
    expect(call({ action: 'musicSave', catalog: data, baseRevision: 0 }).ok).toBe(true);
    expect(gs.post({ action: 'musicCatalog' }).catalog).toEqual(data);
  });

  it('drops fields the format does not have', () => {
    const { gs, call } = setup();
    const data = catalog();
    const extra = clone(data);
    extra.note = 'x';
    extra.categories[0].songs[0].foo = 1;
    expect(call({ action: 'musicSave', catalog: extra, baseRevision: 0 }).ok).toBe(true);
    expect(gs.post({ action: 'musicCatalog' }).catalog).toEqual(data);
  });

  const at = 'Song data is invalid at catalog.categories[0].songs[0]';
  const invalid = [
    ['no catalog', undefined, 'Song data is invalid at catalog: expected an object'],
    ['wrong version', catalog(undefined, { version: 2 }), 'Song data is invalid at catalog.version: expected 1, got 2'],
    ['ranks out of order', catalog([song({ segments: [{ rank: 2, start: 1, end: 9, score: 1 }] })]), `${at}.segments[0].rank: expected 1 (ranks run 1..n in order), got 2`],
    ['end before start', catalog([song({ segments: [{ rank: 1, start: 40, end: 30, score: 1 }] })]), `${at}.segments[0].end: must be after start (start 40, end 30)`],
    ['end equals start', catalog([song({ segments: [{ rank: 1, start: 40, end: 40, score: 1 }] })]), `${at}.segments[0].end: must be after start (start 40, end 40)`],
    ['end past duration', catalog([song({ segments: [{ rank: 1, start: 190, end: 201, score: 1 }] })]), `${at}.segments[0].end: is past the song's duration (end 201, duration 200)`],
    ['fractional start', catalog([song({ segments: [{ rank: 1, start: 1.5, end: 9, score: 1 }] })]), `${at}.segments[0].start: expected whole seconds ≥ 0, got 1.5`],
    ['score above 1', catalog([song({ segments: [{ rank: 1, start: 1, end: 9, score: 1.2 }] })]), `${at}.segments[0].score: expected 0..1, got 1.2`],
    ['edited not boolean', catalog([song({ segments: [{ rank: 1, start: 1, end: 9, score: 1, edited: 'yes' }] })]), `${at}.segments[0].edited: expected true/false, got "yes"`],
    ['no segments', catalog([song({ segments: [] })]), `${at}.segments: must have at least one segment`],
    ['bad videoId', catalog([song({ videoId: 'short' })]), `${at}.videoId: expected an 11-character YouTube id, got "short"`],
    ['empty name', catalog([song({ name: '  ' })]), `${at}.name: must not be empty`],
    ['missing artist', catalog([song({ artist: undefined })]), `${at}.artist: expected a string, got nothing (missing)`],
    ['zero duration', catalog([song({ duration: 0 })]), `${at}.duration: expected seconds > 0, got 0`],
    ['unknown source', catalog([song({ source: 'guess' })]), `${at}.source: expected "heatmap", "fallback" or "manual", got "guess"`],
    ['fallback with heatmap', catalog([song({ source: 'fallback' })]), `${at}.heatmap: must be empty for a "fallback" song`],
    ['manual with heatmap', catalog([song({ source: 'manual' })]), `${at}.heatmap: must be empty for a "manual" song`],
    ['heatmap value out of range', catalog([song({ heatmap: [0.5, 2] })]), `${at}.heatmap[1]: expected a number 0..1, got 2`],
    ['bad category id', catalog(undefined, { categories: [{ id: 'a b', title: 'T', playlistId: '', songs: [] }] }), 'Song data is invalid at catalog.categories[0].id: must be URL-safe (letters, digits, - and _), got "a b"'],
    ['empty category title', catalog(undefined, { categories: [{ id: 'a', title: '', playlistId: '', songs: [] }] }), 'Song data is invalid at catalog.categories[0].title: must not be empty'],
    [
      'duplicate category id',
      catalog(undefined, { categories: [{ id: 'a', title: 'A', playlistId: '', songs: [] }, { id: 'a', title: 'B', playlistId: '', songs: [] }] }),
      'Song data is invalid at catalog.categories[1].id: "a" is used by another category',
    ],
    ['song is not an object', catalog(['x']), `${at}: expected an object`],
  ];

  it.each(invalid)('refuses %s with invalid-catalog naming the field', (_, data, message) => {
    const { gs, call } = setup();
    expect(call({ action: 'musicSave', catalog: data, baseRevision: 0 })).toEqual({ ok: false, error: 'invalid-catalog', message });
    expect(gs.props.has('MUSIC_FILE_ID')).toBe(false);
  });

  it('names the third song in the message', () => {
    const { call } = setup();
    const songs = [song(), song(), song({ segments: [{ rank: 1, start: 40, end: 30, score: 1 }] })];
    expect(call({ action: 'musicSave', catalog: catalog(songs), baseRevision: 0 }).message).toBe(
      'Song data is invalid at catalog.categories[0].songs[2].segments[0].end: must be after start (start 40, end 30)',
    );
  });

  it('refuses a catalog over 5,000,000 characters with too-large', () => {
    const { gs, call } = setup();
    const big = catalog([song({ title: 'x'.repeat(5_000_000) })]);
    expect(call({ action: 'musicSave', catalog: big, baseRevision: 0 })).toEqual({ ok: false, error: 'too-large' });
    expect(gs.props.has('MUSIC_FILE_ID')).toBe(false);
  });

  it('saves the real music catalog and gives it back unchanged', () => {
    const real = JSON.parse(readFileSync(REAL_CATALOG, 'utf8'));
    const { gs, call } = setup();
    expect(call({ action: 'musicSave', catalog: real, baseRevision: 0 })).toMatchObject({ ok: true, revision: 1 });
    expect(gs.drive.files.get(gs.props.get('MUSIC_FILE_ID')).content.toString('utf8')).toBe(JSON.stringify(real));
    expect(gs.post({ action: 'musicCatalog' }).catalog).toEqual(real);
    gs.cache.clear();
    expect(call({ action: 'musicGet' }).catalog).toEqual(real);
    expect(gs.props.get('MUSIC_SONGS')).toBe(String(real.categories.reduce((n, c) => n + c.songs.length, 0)));
  });
});

describe('backups, history and restore', () => {
  /** Saves catalogs whose generatedAt is "rev-<n>" until the revision reaches `count`. */
  function saveMany(call, count, from = 0) {
    for (let rev = from; rev < count; rev++) {
      const reply = call({ action: 'musicSave', catalog: catalog(undefined, { generatedAt: `rev-${rev + 1}` }), baseRevision: rev });
      expect(reply.ok, `save ${rev + 1}`).toBe(true);
    }
  }

  it('backs up the current file before each overwrite', () => {
    const clock = { now: Date.UTC(2026, 11, 10, 9, 30, 5) };
    const { gs, call } = setup({ clock });
    saveMany(call, 1);
    clock.now += 60_000;
    saveMany(call, 3, 1);
    const { backups } = folders(gs);
    const files = gs.drive.children(backups);
    expect(files.map((f) => f.name)).toEqual(['music-catalog-2-20261210-093105.json', 'music-catalog-1-20261210-093105.json']);
    expect(JSON.parse(files[1].content.toString('utf8')).generatedAt).toBe('rev-1');
    expect(JSON.parse(files[0].content.toString('utf8')).generatedAt).toBe('rev-2');
    for (const f of files) expect(f.permissions).toEqual([]);
    const history = call({ action: 'musicHistory' });
    expect(history).toEqual({
      ok: true,
      backups: [
        { id: files[0].id, name: files[0].name, revision: 2, savedAt: '2026-12-10T09:31:05.000Z', songs: 1 },
        { id: files[1].id, name: files[1].name, revision: 1, savedAt: '2026-12-10T09:30:05.000Z', songs: 1 },
      ],
    });
  });

  it('keeps only the newest 20 backups', () => {
    const { gs, call } = setup();
    saveMany(call, 25);
    const { backups } = folders(gs);
    const kept = gs.drive.children(backups);
    expect(kept).toHaveLength(20);
    const trashed = [...gs.drive.files.values()].filter((f) => f.trashed);
    expect(trashed.map((f) => f.appProperties.revision).sort()).toEqual(['1', '2', '3', '4']);
    const history = call({ action: 'musicHistory' }).backups;
    expect(history.map((b) => b.revision)).toEqual(Array.from({ length: 20 }, (_, i) => 24 - i));
  });

  it('pages through Drive when listing backups', () => {
    const { call } = setup({ drive: new FakeDrive({ pageSize: 3 }) });
    saveMany(call, 8);
    expect(call({ action: 'musicHistory' }).backups.map((b) => b.revision)).toEqual([7, 6, 5, 4, 3, 2, 1]);
  });

  it('restores a backup as a new revision, backing up the current file first', () => {
    const { gs, call } = setup();
    saveMany(call, 3);
    const first = call({ action: 'musicHistory' }).backups.find((b) => b.revision === 1);
    expect(call({ action: 'musicRestore', id: first.id, baseRevision: 2 })).toEqual({ ok: false, error: 'conflict', revision: 3 });
    const reply = call({ action: 'musicRestore', id: first.id, baseRevision: 3 });
    expect(reply).toMatchObject({ ok: true, revision: 4 });
    expect(gs.post({ action: 'musicCatalog' })).toMatchObject({ revision: 4, catalog: { generatedAt: 'rev-1' } });
    const history = call({ action: 'musicHistory' }).backups;
    expect(history.map((b) => b.revision)).toEqual([3, 2, 1]);
    const newest = gs.drive.files.get(history[0].id);
    expect(JSON.parse(newest.content.toString('utf8')).generatedAt).toBe('rev-3');
  });

  it('restore answers missing for unknown ids and files outside the backups folder', () => {
    const { gs, call } = setup();
    saveMany(call, 2);
    expect(call({ action: 'musicRestore', id: 'nope', baseRevision: 2 })).toEqual({ ok: false, error: 'missing' });
    expect(call({ action: 'musicRestore', id: '../x', baseRevision: 2 })).toEqual({ ok: false, error: 'missing' });
    expect(call({ action: 'musicRestore', id: gs.props.get('MUSIC_FILE_ID'), baseRevision: 2 })).toEqual({ ok: false, error: 'missing' });
    const trashed = call({ action: 'musicHistory' }).backups[0];
    gs.drive.files.get(trashed.id).trashed = true;
    expect(call({ action: 'musicRestore', id: trashed.id, baseRevision: 2 })).toEqual({ ok: false, error: 'missing' });
    expect(gs.post({ action: 'musicCatalog' }).revision).toBe(2);
  });

  it('restore refuses a backup that was edited into an invalid catalog', () => {
    const { gs, call } = setup();
    saveMany(call, 2);
    const backup = gs.drive.files.get(call({ action: 'musicHistory' }).backups[0].id);
    backup.content = Buffer.from(JSON.stringify(catalog(undefined, { version: 3 })));
    expect(call({ action: 'musicRestore', id: backup.id, baseRevision: 2 })).toEqual({
      ok: false,
      error: 'invalid-catalog',
      message: 'Song data is invalid at catalog.version: expected 1, got 3',
    });
  });

  it('starts a new file when the saved one was deleted from Drive', () => {
    const { gs, call } = setup();
    saveMany(call, 1);
    const oldId = gs.props.get('MUSIC_FILE_ID');
    gs.drive.files.delete(oldId);
    expect(call({ action: 'musicSave', catalog: catalog(), baseRevision: 1 })).toMatchObject({ ok: true, revision: 2 });
    expect(gs.props.get('MUSIC_FILE_ID')).not.toBe(oldId);
    expect(gs.post({ action: 'musicCatalog' }).catalog).toEqual(catalog());
  });

  it('a Drive failure while saving is a server error and keeps the revision', () => {
    const { gs, call } = setup();
    saveMany(call, 1);
    gs.drive.failNext(500, (method, url) => method === 'patch' && url.includes('/upload/'));
    expect(call({ action: 'musicSave', catalog: catalog(), baseRevision: 1 })).toMatchObject({ ok: false, error: 'server' });
    expect(gs.post({ action: 'musicCatalog' }).revision).toBe(1);
  });
});

describe('portfolio document', () => {
  const REAL_PORTFOLIO = join(import.meta.dirname, '..', '..', 'portfolio', 'src', 'data', 'content.json');
  const seed = () => JSON.parse(readFileSync(REAL_PORTFOLIO, 'utf8'));
  const content = (over = {}) => ({ ...seed(), ...over });
  const save = (call, data, baseRevision) => call({ action: 'portfolioSave', content: data, baseRevision });

  /** Saves portfolios whose updatedAt is "rev-<n>" until the portfolio revision reaches `count`. */
  function savePortfolios(call, count, from = 0) {
    for (let rev = from; rev < count; rev++) expect(save(call, content({ updatedAt: `rev-${rev + 1}` }), rev).ok, `portfolio save ${rev + 1}`).toBe(true);
  }
  function saveCatalogs(call, count, from = 0) {
    for (let rev = from; rev < count; rev++) {
      expect(call({ action: 'musicSave', catalog: catalog(undefined, { generatedAt: `rev-${rev + 1}` }), baseRevision: rev }).ok, `music save ${rev + 1}`).toBe(true);
    }
  }

  it('portfolio actions other than portfolioContent need a valid token', () => {
    const gs = loadAdminScript({ password: PASSWORD });
    for (const action of ['portfolioGet', 'portfolioSave', 'portfolioHistory', 'portfolioRestore']) {
      expect(gs.post({ action }), action).toEqual({ ok: false, error: 'invalid' });
    }
    expect(gs.post({ action: 'portfolioContent' })).toEqual({ ok: true, content: null, revision: 0, updatedAt: null });
  });

  it('before the first save: content null, revision 0, no folder made', () => {
    const { gs, call } = setup();
    const empty = { ok: true, content: null, revision: 0, updatedAt: null };
    expect(gs.post({ action: 'portfolioContent' })).toEqual(empty);
    expect(call({ action: 'portfolioGet' })).toEqual(empty);
    expect(call({ action: 'portfolioHistory' })).toEqual({ ok: true, backups: [] });
    expect(gs.props.has('FOLDER_ID')).toBe(false);
  });

  it('saves the real seed as revision 1 in portfolio-content.json and reads it back unchanged', () => {
    const clock = { now: Date.UTC(2026, 11, 10, 9, 30, 0) };
    const { gs, call } = setup({ clock });
    const real = seed();
    expect(save(call, real, 0)).toEqual({ ok: true, revision: 1, updatedAt: '2026-12-10T09:30:00.000Z' });
    const file = gs.drive.files.get(gs.props.get('PORTFOLIO_FILE_ID'));
    expect(file).toMatchObject({ name: 'portfolio-content.json', mimeType: 'application/json', parents: [gs.props.get('FOLDER_ID')], permissions: [] });
    expect(file.content.toString('utf8')).toBe(JSON.stringify(real));
    expect(gs.props.get('PORTFOLIO_REVISION')).toBe('1');
    expect(gs.props.get('PORTFOLIO_UPDATED_AT')).toBe('2026-12-10T09:30:00.000Z');
    const read = { ok: true, content: real, revision: 1, updatedAt: '2026-12-10T09:30:00.000Z' };
    expect(gs.post({ action: 'portfolioContent' })).toEqual(read);
    expect(call({ action: 'portfolioGet' })).toEqual(read);
    gs.cache.clear();
    expect(gs.post({ action: 'portfolioContent' })).toEqual(read);
    expect(gs.props.has('MUSIC_REVISION')).toBe(false);
    expect(gs.post({ action: 'musicCatalog' })).toEqual({ ok: true, catalog: null, revision: 0, updatedAt: null });
  });

  it('a stale or missing baseRevision is a conflict and changes nothing', () => {
    const { gs, call } = setup();
    savePortfolios(call, 1);
    const other = content({ documentTitle: 'Other' });
    expect(save(call, other, 0)).toEqual({ ok: false, error: 'conflict', revision: 1 });
    expect(call({ action: 'portfolioSave', content: other })).toEqual({ ok: false, error: 'conflict', revision: 1 });
    expect(save(call, other, '1')).toEqual({ ok: false, error: 'conflict', revision: 1 });
    expect(gs.post({ action: 'portfolioContent' }).content.documentTitle).toBe(seed().documentTitle);
    expect(save(call, other, 1)).toMatchObject({ ok: true, revision: 2 });
    expect(gs.post({ action: 'portfolioContent' })).toMatchObject({ content: other, revision: 2 });
  });

  it('drops keys the format does not have, at every level', () => {
    const { gs, call } = setup();
    const extra = seed();
    extra.note = 'x';
    extra.home2.extra = 1;
    extra.aboutCard.age = 30;
    extra.footer.footerSocialDetails[0].color = 'blue';
    extra.projects[0].stars = 5;
    expect(save(call, extra, 0).ok).toBe(true);
    expect(gs.post({ action: 'portfolioContent' }).content).toEqual(seed());
  });

  it('accepts empty strings where allowed and Tb icons', () => {
    const { gs, call } = setup();
    const data = content({ githubProfile: '', githubUserName: '', titles: ['', 'One'], skillsetIconName: ['TbBrandReact'], toolsSkillsetIconName: [] });
    data.projects = [{ title: 'P', description: '', githubLink: '', demoLink: 'http://example.com', image: '' }];
    expect(save(call, data, 0).ok).toBe(true);
    expect(gs.post({ action: 'portfolioContent' }).content).toEqual(data);
  });

  const NEW_KEYS = ['headline', 'highlights', 'experience', 'email'];
  const oldShape = () => {
    const data = seed();
    for (const key of NEW_KEYS) delete data[key];
    return data;
  };

  it('content saved before the additions still validates and comes back with the defaults', () => {
    const { gs, call } = setup();
    const old = oldShape();
    expect(Object.keys(seed())).toEqual(expect.arrayContaining(NEW_KEYS));
    expect(save(call, old, 0).ok).toBe(true);
    const read = gs.post({ action: 'portfolioContent' }).content;
    expect(read).toEqual({ ...old, headline: '', highlights: [], experience: [], email: '' });
    expect(Object.keys(read)).toEqual(Object.keys(seed()));
  });

  it('a backup saved before the additions restores with the defaults', () => {
    const { gs, call } = setup();
    expect(save(call, oldShape(), 0).ok).toBe(true);
    expect(save(call, seed(), 1).ok).toBe(true);
    const backup = gs.drive.files.get(call({ action: 'portfolioHistory' }).backups[0].id);
    backup.content = Buffer.from(JSON.stringify(oldShape()));
    expect(call({ action: 'portfolioRestore', id: backup.id, baseRevision: 2 })).toMatchObject({ ok: true, revision: 3 });
    expect(gs.post({ action: 'portfolioContent' }).content).toEqual({ ...oldShape(), headline: '', highlights: [], experience: [], email: '' });
  });

  it('keeps the new keys at their limits and drops unknown keys inside them', () => {
    const { gs, call } = setup();
    const job = { role: 'R', company: 'C', period: '', location: '', summary: '', points: Array.from({ length: 12 }, (_, i) => `p${i}`) };
    const data = content({
      headline: '',
      highlights: Array.from({ length: 6 }, () => ({ value: 'x'.repeat(16), label: 'y'.repeat(80) })),
      experience: Array.from({ length: 20 }, () => job),
      email: 'me@example.com',
    });
    const extra = clone(data);
    extra.highlights[0].note = 1;
    extra.experience[0].stars = 5;
    expect(save(call, extra, 0).ok).toBe(true);
    expect(gs.post({ action: 'portfolioContent' }).content).toEqual(data);
  });

  const at = 'Portfolio data is invalid at content';
  const withAbout = (over) => content({ aboutCard: { ...seed().aboutCard, ...over } });
  const withFooter = (over) => content({ footer: { ...seed().footer, ...over } });
  const withProject = (over) => content({ projects: [{ ...seed().projects[0], ...over }] });
  const highlight = { value: '5+', label: 'years' };
  const job = { role: 'R', company: 'C', period: '', location: '', summary: '', points: [] };
  const withHighlight = (over) => content({ highlights: [highlight, { ...highlight, ...over }] });
  const withJob = (over) => content({ experience: [{ ...job, ...over }] });
  const many = (item) => Array.from({ length: 51 }, () => item);
  const invalid = [
    ['no content', undefined, `${at}: expected an object`],
    ['an array', [], `${at}: expected an object`],
    ['wrong version', content({ version: 2 }), `${at}.version: expected 1, got 2`],
    ['missing updatedAt', content({ updatedAt: undefined }), `${at}.updatedAt: expected a string, got nothing (missing)`],
    ['empty documentTitle', content({ documentTitle: ' ' }), `${at}.documentTitle: must not be empty`],
    ['titles not an array', content({ titles: 'Engineer' }), `${at}.titles: expected an array, got "Engineer"`],
    ['no titles', content({ titles: [] }), `${at}.titles: needs at least one non-empty line`],
    ['only empty titles', content({ titles: ['', ' '] }), `${at}.titles: needs at least one non-empty line`],
    ['title not a string', content({ titles: ['A', 3] }), `${at}.titles[1]: expected a string, got 3`],
    ['missing home2', content({ home2: undefined }), `${at}.home2: expected an object`],
    ['detailsAboutMe missing', content({ home2: {} }), `${at}.home2.detailsAboutMe: expected an array, got nothing (missing)`],
    ['missing aboutCard key', withAbout({ location: undefined }), `${at}.aboutCard.location: expected a string, got nothing (missing)`],
    ['hobby not a string', withAbout({ hobbieslist: [null] }), `${at}.aboutCard.hobbieslist[0]: expected a string, got null`],
    ['skill icon from the wrong set', content({ skillsetIconName: ['DiReact', 'AiFillGithub'] }), `${at}.skillsetIconName[1]: expected a react-icons name starting with Di, Si or Tb, got "AiFillGithub"`],
    ['tool icon with a space', content({ toolsSkillsetIconName: ['Si Postman'] }), `${at}.toolsSkillsetIconName[0]: expected a react-icons name starting with Di, Si or Tb, got "Si Postman"`],
    ['showGithubProfile not boolean', content({ showGithubProfile: 'yes' }), `${at}.showGithubProfile: expected true/false, got "yes"`],
    ['githubProfile not a link', content({ githubProfile: 'github.com/rahul654' }), `${at}.githubProfile: expected a link starting with http:// or https:// (or empty), got "github.com/rahul654"`],
    ['missing footer', content({ footer: null }), `${at}.footer: expected an object`],
    ['social icon from the skills sets', withFooter({ footerSocialDetails: [{ socialLink: 'https://x.com', socialIconType: 'SiX' }] }), `${at}.footer.footerSocialDetails[0].socialIconType: expected a react-icons name starting with Ai or Fa, got "SiX"`],
    ['social link not a link', withFooter({ footerSocialDetails: [{ socialLink: 'javascript:alert(1)', socialIconType: 'FaX' }] }), `${at}.footer.footerSocialDetails[0].socialLink: expected a link starting with http:// or https:// (or empty), got "javascript:alert(1)"`],
    ['social not an object', withFooter({ footerSocialDetails: ['x'] }), `${at}.footer.footerSocialDetails[0]: expected an object`],
    ['empty project title', withProject({ title: '' }), `${at}.projects[0].title: must not be empty`],
    ['project demoLink not a link', withProject({ demoLink: 'ftp://x' }), `${at}.projects[0].demoLink: expected a link starting with http:// or https:// (or empty), got "ftp://x"`],
    ['project image missing', withProject({ image: undefined }), `${at}.projects[0].image: expected a string, got nothing (missing)`],
    ['51 titles', content({ titles: many('T') }), `${at}.titles: expected at most 50 items, got 51`],
    ['51 skills', content({ skillsetIconName: many('DiReact') }), `${at}.skillsetIconName: expected at most 50 items, got 51`],
    ['51 hobbies', withAbout({ hobbieslist: many('x') }), `${at}.aboutCard.hobbieslist: expected at most 50 items, got 51`],
    ['51 socials', withFooter({ footerSocialDetails: many({ socialLink: '', socialIconType: 'FaX' }) }), `${at}.footer.footerSocialDetails: expected at most 50 items, got 51`],
    ['51 projects', content({ projects: many(seed().projects[0]) }), `${at}.projects: expected at most 50 items, got 51`],
    ['headline not a string', content({ headline: null }), `${at}.headline: expected a string, got null`],
    ['highlights not an array', content({ highlights: {} }), `${at}.highlights: expected an array, got an object`],
    ['7 highlights', content({ highlights: Array.from({ length: 7 }, () => highlight) }), `${at}.highlights: expected at most 6 items, got 7`],
    ['highlight not an object', content({ highlights: ['5+'] }), `${at}.highlights[0]: expected an object`],
    ['highlight value empty', withHighlight({ value: ' ' }), `${at}.highlights[1].value: must not be empty`],
    ['highlight value too long', withHighlight({ value: 'x'.repeat(17) }), `${at}.highlights[1].value: expected at most 16 characters, got 17`],
    ['highlight label empty', withHighlight({ label: '' }), `${at}.highlights[1].label: must not be empty`],
    ['highlight label too long', withHighlight({ label: 'x'.repeat(81) }), `${at}.highlights[1].label: expected at most 80 characters, got 81`],
    ['highlight label missing', withHighlight({ label: undefined }), `${at}.highlights[1].label: expected a string, got nothing (missing)`],
    ['experience not an array', content({ experience: 'x' }), `${at}.experience: expected an array, got "x"`],
    ['21 experiences', content({ experience: Array.from({ length: 21 }, () => job) }), `${at}.experience: expected at most 20 items, got 21`],
    ['experience role empty', withJob({ role: '' }), `${at}.experience[0].role: must not be empty`],
    ['experience company empty', withJob({ company: '  ' }), `${at}.experience[0].company: must not be empty`],
    ['experience period missing', withJob({ period: undefined }), `${at}.experience[0].period: expected a string, got nothing (missing)`],
    ['experience summary not a string', withJob({ summary: 3 }), `${at}.experience[0].summary: expected a string, got 3`],
    ['experience points missing', withJob({ points: undefined }), `${at}.experience[0].points: expected an array, got nothing (missing)`],
    ['experience point not a string', withJob({ points: ['a', 2] }), `${at}.experience[0].points[1]: expected a string, got 2`],
    ['13 experience points', withJob({ points: Array.from({ length: 13 }, () => 'p') }), `${at}.experience[0].points: expected at most 12 items, got 13`],
    ['email not a string', content({ email: 5 }), `${at}.email: expected a string, got 5`],
    ['email without a domain', content({ email: 'me@example' }), `${at}.email: expected an e-mail address like name@example.com (or empty), got "me@example"`],
    ['email without @', content({ email: 'example.com' }), `${at}.email: expected an e-mail address like name@example.com (or empty), got "example.com"`],
    ['email with a space', content({ email: 'me @example.com' }), `${at}.email: expected an e-mail address like name@example.com (or empty), got "me @example.com"`],
  ];

  it.each(invalid)('refuses %s with invalid-content naming the field', (_, data, message) => {
    const { gs, call } = setup();
    expect(save(call, data, 0)).toEqual({ ok: false, error: 'invalid-content', message });
    expect(gs.props.has('PORTFOLIO_FILE_ID')).toBe(false);
  });

  it('50 items in a list is fine', () => {
    const { call } = setup();
    expect(save(call, content({ titles: Array.from({ length: 50 }, (_, i) => `T${i}`) }), 0).ok).toBe(true);
  });

  it('refuses content over 1,000,000 characters with too-large', () => {
    const { gs, call } = setup();
    expect(save(call, content({ documentTitle: 'x'.repeat(1_000_000) }), 0)).toEqual({ ok: false, error: 'too-large' });
    expect(gs.props.has('PORTFOLIO_FILE_ID')).toBe(false);
  });

  it('caches by document: music and portfolio at the same revision never mix', () => {
    const { gs, call } = setup();
    saveCatalogs(call, 1);
    savePortfolios(call, 1);
    expect([...gs.cache.keys()].filter((k) => k.endsWith(':n')).sort()).toEqual(['music:1:n', 'portfolio:1:n']);
    const before = gs.drive.calls.length;
    expect(gs.post({ action: 'musicCatalog' })).toMatchObject({ revision: 1, catalog: catalog(undefined, { generatedAt: 'rev-1' }) });
    expect(gs.post({ action: 'portfolioContent' })).toMatchObject({ revision: 1, content: content({ updatedAt: 'rev-1' }) });
    expect(gs.drive.calls.length).toBe(before);
  });

  it('history is per document', () => {
    const clock = { now: Date.UTC(2026, 11, 10, 9, 30, 5) };
    const { gs, call } = setup({ clock });
    saveCatalogs(call, 3);
    savePortfolios(call, 3);
    const music = call({ action: 'musicHistory' }).backups;
    const portfolio = call({ action: 'portfolioHistory' }).backups;
    expect(music.map((b) => b.name)).toEqual(['music-catalog-2-20261210-093005.json', 'music-catalog-1-20261210-093005.json']);
    expect(music.map((b) => b.songs)).toEqual([1, 1]);
    const files = gs.drive.children(gs.props.get('BACKUPS_FOLDER_ID'));
    const byName = Object.fromEntries(files.map((f) => [f.name, f]));
    expect(portfolio).toEqual([
      { id: byName['portfolio-2-20261210-093005.json'].id, name: 'portfolio-2-20261210-093005.json', revision: 2, savedAt: '2026-12-10T09:30:05.000Z' },
      { id: byName['portfolio-1-20261210-093005.json'].id, name: 'portfolio-1-20261210-093005.json', revision: 1, savedAt: '2026-12-10T09:30:05.000Z' },
    ]);
    expect(byName['portfolio-1-20261210-093005.json'].appProperties).toEqual({ kind: 'portfolio-backup', revision: '1', savedAt: '2026-12-10T09:30:05.000Z' });
    expect(byName['music-catalog-1-20261210-093005.json'].appProperties.kind).toBe('music-backup');
    expect(JSON.parse(byName['portfolio-2-20261210-093005.json'].content.toString('utf8')).updatedAt).toBe('rev-2');
  });

  it('files without appProperties.kind are sorted by name prefix', () => {
    const { gs, call } = setup();
    saveCatalogs(call, 2);
    savePortfolios(call, 2);
    for (const f of gs.drive.children(gs.props.get('BACKUPS_FOLDER_ID'))) f.appProperties = undefined;
    expect(call({ action: 'musicHistory' }).backups).toMatchObject([{ name: expect.stringMatching(/^music-catalog-1-/), revision: 1, songs: null }]);
    expect(call({ action: 'portfolioHistory' }).backups).toMatchObject([{ name: expect.stringMatching(/^portfolio-1-/), revision: 1 }]);
  });

  it('pruning is per document: 25 portfolio saves keep 20 portfolio backups and every music backup', () => {
    const { gs, call } = setup();
    saveCatalogs(call, 4);
    savePortfolios(call, 25);
    saveCatalogs(call, 5, 4);
    const kept = gs.drive.children(gs.props.get('BACKUPS_FOLDER_ID'));
    expect(kept.filter((f) => f.appProperties.kind === 'portfolio-backup')).toHaveLength(20);
    expect(kept.filter((f) => f.appProperties.kind === 'music-backup')).toHaveLength(4);
    const trashed = [...gs.drive.files.values()].filter((f) => f.trashed);
    expect(trashed.every((f) => f.appProperties.kind === 'portfolio-backup')).toBe(true);
    expect(trashed.map((f) => f.appProperties.revision).sort()).toEqual(['1', '2', '3', '4']);
    expect(call({ action: 'musicHistory' }).backups.map((b) => b.revision)).toEqual([4, 3, 2, 1]);
    expect(call({ action: 'portfolioHistory' }).backups.map((b) => b.revision)).toEqual(Array.from({ length: 20 }, (_, i) => 24 - i));
  });

  it('25 music saves keep 20 music backups and every portfolio backup', () => {
    const { gs, call } = setup();
    savePortfolios(call, 3);
    saveCatalogs(call, 25);
    expect(call({ action: 'portfolioHistory' }).backups.map((b) => b.revision)).toEqual([2, 1]);
    expect(call({ action: 'musicHistory' }).backups).toHaveLength(20);
    expect([...gs.drive.files.values()].filter((f) => f.trashed).every((f) => f.appProperties.kind === 'music-backup')).toBe(true);
  });

  it('restores a portfolio backup as a new revision', () => {
    const { gs, call } = setup();
    savePortfolios(call, 3);
    const first = call({ action: 'portfolioHistory' }).backups.find((b) => b.revision === 1);
    expect(call({ action: 'portfolioRestore', id: first.id, baseRevision: 2 })).toEqual({ ok: false, error: 'conflict', revision: 3 });
    expect(call({ action: 'portfolioRestore', id: first.id, baseRevision: 3 })).toMatchObject({ ok: true, revision: 4 });
    expect(gs.post({ action: 'portfolioContent' })).toMatchObject({ revision: 4, content: { updatedAt: 'rev-1' } });
    expect(call({ action: 'portfolioHistory' }).backups.map((b) => b.revision)).toEqual([3, 2, 1]);
    expect(gs.post({ action: 'musicCatalog' }).revision).toBe(0);
  });

  it("each restore refuses the other document's backups with missing", () => {
    const { gs, call } = setup();
    saveCatalogs(call, 2);
    savePortfolios(call, 2);
    const musicBackup = call({ action: 'musicHistory' }).backups[0];
    const portfolioBackup = call({ action: 'portfolioHistory' }).backups[0];
    expect(call({ action: 'portfolioRestore', id: musicBackup.id, baseRevision: 2 })).toEqual({ ok: false, error: 'missing' });
    expect(call({ action: 'musicRestore', id: portfolioBackup.id, baseRevision: 2 })).toEqual({ ok: false, error: 'missing' });
    expect(call({ action: 'portfolioRestore', id: gs.props.get('PORTFOLIO_FILE_ID'), baseRevision: 2 })).toEqual({ ok: false, error: 'missing' });
    expect(gs.post({ action: 'musicCatalog' }).revision).toBe(2);
    expect(gs.post({ action: 'portfolioContent' }).revision).toBe(2);
  });

  it('restore refuses a portfolio backup that is not valid JSON or not valid content', () => {
    const { gs, call } = setup();
    savePortfolios(call, 2);
    const backup = gs.drive.files.get(call({ action: 'portfolioHistory' }).backups[0].id);
    backup.content = Buffer.from('{oops');
    expect(call({ action: 'portfolioRestore', id: backup.id, baseRevision: 2 })).toEqual({
      ok: false,
      error: 'invalid-content',
      message: 'Portfolio data is invalid at content: the backup is not JSON',
    });
    backup.content = Buffer.from(JSON.stringify(content({ version: 3 })));
    expect(call({ action: 'portfolioRestore', id: backup.id, baseRevision: 2 })).toEqual({
      ok: false,
      error: 'invalid-content',
      message: 'Portfolio data is invalid at content.version: expected 1, got 3',
    });
  });
});

describe('musicIndex and musicPage', () => {
  const songs = (n, prefix = 'a') => Array.from({ length: n }, (_, i) => song({ videoId: `${prefix}${String(i).padStart(10, '0')}`, name: `Song ${i}` }));
  const twoCategories = () =>
    catalog(undefined, {
      categories: [
        { id: 'hindi', title: 'Hindi', playlistId: 'PL1', songs: songs(75) },
        { id: 'empty', title: 'Empty', playlistId: '', songs: [] },
      ],
    });

  it('before the first save: revision 0, no categories, every category missing', () => {
    const { gs } = setup();
    expect(gs.post({ action: 'musicIndex' })).toEqual({ ok: true, revision: 0, updatedAt: null, generatedAt: null, categories: [] });
    expect(gs.post({ action: 'musicPage', category: 'hindi' })).toEqual({ ok: false, error: 'missing' });
  });

  it('musicIndex lists every category with its song count and the revision', () => {
    const clock = { now: Date.UTC(2026, 11, 11, 8, 0, 0) };
    const { gs, call } = setup({ clock });
    call({ action: 'musicSave', catalog: twoCategories(), baseRevision: 0 });
    expect(gs.post({ action: 'musicIndex' })).toEqual({
      ok: true,
      revision: 1,
      updatedAt: '2026-12-11T08:00:00.000Z',
      generatedAt: '2026-12-10',
      categories: [
        { id: 'hindi', title: 'Hindi', playlistId: 'PL1', count: 75 },
        { id: 'empty', title: 'Empty', playlistId: '', count: 0 },
      ],
    });
  });

  it('pages are slices of the saved songs, in order', () => {
    const { gs, call } = setup();
    const data = twoCategories();
    call({ action: 'musicSave', catalog: data, baseRevision: 0 });
    const all = data.categories[0].songs;
    const page = (body) => gs.post({ action: 'musicPage', category: 'hindi', ...body });
    expect(page({})).toEqual({ ok: true, revision: 1, category: 'hindi', offset: 0, total: 75, songs: all.slice(0, 30) });
    expect(page({ offset: 30, limit: 30 }).songs).toEqual(all.slice(30, 60));
    expect(page({ offset: 60, limit: 30 })).toMatchObject({ offset: 60, total: 75, songs: all.slice(60) });
    expect(page({ offset: 60, limit: 30 }).songs).toHaveLength(15);
    expect(page({ offset: 74, limit: 1 }).songs).toEqual([all[74]]);
    expect(page({ offset: 75 })).toEqual({ ok: true, revision: 1, category: 'hindi', offset: 75, total: 75, songs: [] });
    expect(page({ offset: 500, limit: 50 })).toEqual({ ok: true, revision: 1, category: 'hindi', offset: 500, total: 75, songs: [] });
    expect(page({ limit: 50 }).songs).toHaveLength(50);
    expect(gs.post({ action: 'musicPage', category: 'empty' })).toEqual({ ok: true, revision: 1, category: 'empty', offset: 0, total: 0, songs: [] });
  });

  it('refuses bad offsets and limits with bad-request and unknown categories with missing', () => {
    const { gs, call } = setup();
    call({ action: 'musicSave', catalog: twoCategories(), baseRevision: 0 });
    const page = (body) => gs.post({ action: 'musicPage', category: 'hindi', ...body });
    for (const bad of [{ limit: 0 }, { limit: 51 }, { limit: 2.5 }, { limit: '10' }, { offset: -1 }, { offset: 1.5 }, { offset: '0' }, { limit: true }, { offset: [] }]) {
      expect(page(bad), JSON.stringify(bad)).toEqual({ ok: false, error: 'bad-request' });
    }
    expect(gs.post({ action: 'musicPage' })).toEqual({ ok: false, error: 'bad-request' });
    expect(gs.post({ action: 'musicPage', category: 'nope' })).toEqual({ ok: false, error: 'missing' });
    expect(gs.post({ action: 'musicPage', category: 'Hindi' })).toEqual({ ok: false, error: 'missing' });
    expect(page({ limit: 1 }).songs).toHaveLength(1);
  });

  it('a stale revision gets the current revision’s page', () => {
    const { gs, call } = setup();
    call({ action: 'musicSave', catalog: twoCategories(), baseRevision: 0 });
    const next = twoCategories();
    next.categories[0].songs = songs(3, 'b');
    call({ action: 'musicSave', catalog: next, baseRevision: 1 });
    expect(gs.post({ action: 'musicPage', category: 'hindi', revision: 1 })).toEqual({ ok: true, revision: 2, category: 'hindi', offset: 0, total: 3, songs: next.categories[0].songs });
    expect(gs.post({ action: 'musicIndex' }).categories[0].count).toBe(3);
  });

  it('reads from the same cache as musicCatalog: no Drive call while cached, one when the cache is empty', () => {
    const { gs, call } = setup();
    call({ action: 'musicSave', catalog: twoCategories(), baseRevision: 0 });
    const before = gs.drive.calls.length;
    gs.post({ action: 'musicIndex' });
    gs.post({ action: 'musicPage', category: 'hindi', offset: 30 });
    expect(gs.drive.calls.length).toBe(before);
    gs.cache.clear();
    gs.post({ action: 'musicPage', category: 'hindi' });
    gs.post({ action: 'musicIndex' });
    gs.post({ action: 'musicCatalog' });
    expect(gs.drive.calls.length).toBe(before + 1);
  });

  it('pages through the real catalog to the same songs', () => {
    const real = JSON.parse(readFileSync(REAL_CATALOG, 'utf8'));
    const { gs, call } = setup();
    call({ action: 'musicSave', catalog: real, baseRevision: 0 });
    const index = gs.post({ action: 'musicIndex' });
    expect(index.categories.map((c) => c.count)).toEqual(real.categories.map((c) => c.songs.length));
    for (const cat of real.categories) {
      const got = [];
      for (let offset = 0; offset < cat.songs.length; offset += 50) got.push(...gs.post({ action: 'musicPage', category: cat.id, offset, limit: 50 }).songs);
      expect(got).toEqual(cat.songs);
    }
  });
});

describe('portfolio resume', () => {
  const pdf = (body = 'Hello') =>
    Buffer.from(`%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n% ${body} \u00e9\u00ff binary: \x00\x01\x80\xfe\n%%EOF\n`, 'latin1');
  const b64 = (buf) => buf.toString('base64');
  const upload = (call, buf, name = 'Rahul CV.pdf') => call({ action: 'portfolioResumeUpload', name, data: b64(buf) });
  const resumeBackups = (gs) => gs.drive.children(gs.props.get('BACKUPS_FOLDER_ID')).filter((f) => f.appProperties?.kind === 'resume-backup');

  it('info and download are null before the first upload; no folder made', () => {
    const { gs, call } = setup();
    expect(gs.post({ action: 'portfolioResumeInfo' })).toEqual({ ok: true, resume: null });
    expect(gs.post({ action: 'portfolioResume' })).toEqual({ ok: true, resume: null });
    expect(call({ action: 'portfolioResumeDelete' })).toEqual({ ok: true });
    expect(gs.props.has('FOLDER_ID')).toBe(false);
  });

  it('upload and delete need a valid token', () => {
    const gs = loadAdminScript({ password: PASSWORD });
    for (const action of ['portfolioResumeUpload', 'portfolioResumeDelete']) {
      expect(gs.post({ action, name: 'a.pdf', data: b64(pdf()) }), action).toEqual({ ok: false, error: 'invalid' });
      expect(gs.post({ action, token: '1.2.3', data: b64(pdf()) }), action).toEqual({ ok: false, error: 'invalid' });
    }
    expect(gs.props.has('RESUME_FILE_ID')).toBe(false);
  });

  it('stores the PDF privately as resume.pdf and gives back the same bytes', () => {
    const clock = { now: Date.UTC(2026, 11, 11, 10, 0, 0) };
    const { gs, call } = setup({ clock });
    const file = pdf();
    const meta = { name: 'Rahul CV.pdf', size: file.length, updatedAt: '2026-12-11T10:00:00.000Z' };
    expect(upload(call, file)).toEqual({ ok: true, resume: meta });
    const stored = gs.drive.files.get(gs.props.get('RESUME_FILE_ID'));
    expect(stored).toMatchObject({ name: 'resume.pdf', mimeType: 'application/pdf', parents: [gs.props.get('FOLDER_ID')], permissions: [], sharing: undefined });
    expect(stored.content.equals(file)).toBe(true);
    expect(gs.drive.calls.some((c) => c.url.includes('/permissions'))).toBe(false);
    expect(gs.props.get('RESUME_NAME')).toBe('Rahul CV.pdf');
    expect(gs.props.get('RESUME_SIZE')).toBe(String(file.length));
    expect(gs.props.get('RESUME_UPDATED_AT')).toBe(meta.updatedAt);
    expect(gs.post({ action: 'portfolioResumeInfo' })).toEqual({ ok: true, resume: meta });
    expect(gs.post({ action: 'portfolioResume' })).toEqual({ ok: true, resume: { ...meta, data: b64(file) } });
    expect(resumeBackups(gs)).toEqual([]);
  });

  it('accepts a data: URL prefix and line breaks in the base64', () => {
    const { gs, call } = setup();
    const file = pdf('wrapped');
    const wrapped = `data:application/pdf;base64,${b64(file).replace(/(.{20})/g, '$1\n')}`;
    expect(call({ action: 'portfolioResumeUpload', name: 'x.pdf', data: wrapped }).ok).toBe(true);
    expect(gs.post({ action: 'portfolioResume' }).resume.data).toBe(b64(file));
  });

  it('refuses files that are not PDFs, empty or not base64 with invalid-file', () => {
    const { gs, call } = setup();
    const refuse = (data) => call({ action: 'portfolioResumeUpload', name: 'a.pdf', data });
    expect(refuse(b64(Buffer.from('<html>not a pdf</html>')))).toEqual({ ok: false, error: 'invalid-file', message: 'The file is not a PDF (a PDF starts with %PDF-).' });
    expect(refuse(b64(Buffer.from('%PDF')))).toMatchObject({ ok: false, error: 'invalid-file' });
    expect(refuse('')).toEqual({ ok: false, error: 'invalid-file', message: 'The file is empty.' });
    expect(refuse(undefined)).toEqual({ ok: false, error: 'invalid-file', message: 'No file data was sent.' });
    expect(refuse('%%%not base64%%%')).toEqual({ ok: false, error: 'invalid-file', message: 'The file data is not valid base64.' });
    expect(gs.props.has('RESUME_FILE_ID')).toBe(false);
    expect(gs.props.has('FOLDER_ID')).toBe(false);
  });

  it('refuses more than 5 MB with too-large; exactly 5 MB is fine', () => {
    const { gs, call } = setup();
    const sized = (n) => Buffer.concat([pdf(), Buffer.alloc(n - pdf().length, 0x20)]);
    expect(upload(call, sized(5 * 1024 * 1024 + 1))).toEqual({ ok: false, error: 'too-large' });
    expect(upload(call, sized(5 * 1024 * 1024 + 4096))).toEqual({ ok: false, error: 'too-large' });
    expect(gs.props.has('RESUME_FILE_ID')).toBe(false);
    expect(upload(call, sized(5 * 1024 * 1024))).toMatchObject({ ok: true, resume: { size: 5 * 1024 * 1024 } });
  });

  it('cleans the shown name', () => {
    const { call } = setup();
    const named = (name) => call({ action: 'portfolioResumeUpload', name, data: b64(pdf()) }).resume.name;
    expect(named('C:\\Users\\me\\Documents\\cv.pdf')).toBe('cv.pdf');
    expect(named('../../etc/passwd')).toBe('passwd.pdf');
    expect(named('My\u0000 Re\u202esume\n.PDF')).toBe('My Resume.pdf');
    expect(named('notes.txt')).toBe('notes.txt.pdf');
    expect(named('')).toBe('resume.pdf');
    expect(named(undefined)).toBe('resume.pdf');
    expect(named(42)).toBe('resume.pdf');
    expect(named('a/')).toBe('resume.pdf');
    expect(named('...pdf')).toBe('resume.pdf');
    expect(named('.pdf')).toBe('resume.pdf');
    expect(named('.hidden')).toBe('hidden.pdf');
    const long = named(`${'x'.repeat(300)}.pdf`);
    expect(long).toHaveLength(120);
    expect(long.endsWith('xxx.pdf')).toBe(true);
  });

  it('a replace backs up the previous file (kind resume-backup) and keeps only the newest 5', () => {
    const clock = { now: Date.UTC(2026, 11, 11, 10, 0, 0) };
    const { gs, call } = setup({ clock });
    const files = Array.from({ length: 8 }, (_, i) => pdf(`version ${i + 1}`));
    const firstId = (upload(call, files[0], 'v1.pdf'), gs.props.get('RESUME_FILE_ID'));
    clock.now += 1000;
    upload(call, files[1], 'v2.pdf');
    const [backup] = resumeBackups(gs);
    expect(backup).toMatchObject({ name: 'resume-20261211-100001.pdf', mimeType: 'application/pdf', permissions: [] });
    expect(backup.appProperties).toEqual({ kind: 'resume-backup', name: 'v1.pdf', savedAt: '2026-12-11T10:00:00.000Z' });
    expect(backup.content.equals(files[0])).toBe(true);
    expect(gs.props.get('RESUME_FILE_ID')).toBe(firstId); // updated in place
    expect(gs.drive.files.get(firstId).content.equals(files[1])).toBe(true);
    for (let i = 2; i < files.length; i++) {
      clock.now += 1000;
      upload(call, files[i], `v${i + 1}.pdf`);
    }
    const kept = resumeBackups(gs);
    expect(kept.map((f) => f.appProperties.name)).toEqual(['v7.pdf', 'v6.pdf', 'v5.pdf', 'v4.pdf', 'v3.pdf']);
    const trashed = [...gs.drive.files.values()].filter((f) => f.trashed);
    expect(trashed.map((f) => f.appProperties.name).sort()).toEqual(['v1.pdf', 'v2.pdf']);
    expect(gs.post({ action: 'portfolioResume' }).resume).toMatchObject({ name: 'v8.pdf', data: b64(files[7]) });
  });

  it('delete backs the file up, trashes it and leaves no resume', () => {
    const { gs, call } = setup();
    const file = pdf();
    upload(call, file);
    const id = gs.props.get('RESUME_FILE_ID');
    expect(call({ action: 'portfolioResumeDelete' })).toEqual({ ok: true });
    expect(gs.drive.files.get(id).trashed).toBe(true);
    const [backup] = resumeBackups(gs);
    expect(backup.content.equals(file)).toBe(true);
    expect(backup.appProperties.name).toBe('Rahul CV.pdf');
    for (const k of ['RESUME_FILE_ID', 'RESUME_NAME', 'RESUME_SIZE', 'RESUME_UPDATED_AT']) expect(gs.props.has(k), k).toBe(false);
    expect(gs.post({ action: 'portfolioResumeInfo' })).toEqual({ ok: true, resume: null });
    expect(gs.post({ action: 'portfolioResume' })).toEqual({ ok: true, resume: null });
    expect(call({ action: 'portfolioResumeDelete' })).toEqual({ ok: true });
    expect(resumeBackups(gs)).toHaveLength(1);
    expect(upload(call, pdf('new')).ok).toBe(true);
    expect(gs.props.get('RESUME_FILE_ID')).not.toBe(id);
    expect(resumeBackups(gs)).toHaveLength(1);
  });

  it('starts a new file when the stored one was deleted from Drive', () => {
    const { gs, call } = setup();
    upload(call, pdf());
    const oldId = gs.props.get('RESUME_FILE_ID');
    gs.drive.files.delete(oldId);
    expect(gs.post({ action: 'portfolioResume' })).toEqual({ ok: true, resume: null });
    expect(upload(call, pdf('again')).ok).toBe(true);
    expect(gs.props.get('RESUME_FILE_ID')).not.toBe(oldId);
    expect(gs.post({ action: 'portfolioResume' }).resume.data).toBe(b64(pdf('again')));
  });

  it('resume backups never show in or get pruned by music/portfolio history, and the other way round', () => {
    const REAL_PORTFOLIO = join(import.meta.dirname, '..', '..', 'portfolio', 'src', 'data', 'content.json');
    const content = JSON.parse(readFileSync(REAL_PORTFOLIO, 'utf8'));
    const { gs, call } = setup();
    for (let i = 0; i < 4; i++) upload(call, pdf(`r${i}`), `r${i}.pdf`);
    for (let rev = 0; rev < 25; rev++) call({ action: 'musicSave', catalog: catalog(undefined, { generatedAt: `rev-${rev + 1}` }), baseRevision: rev });
    for (let rev = 0; rev < 25; rev++) call({ action: 'portfolioSave', content: { ...content, updatedAt: `rev-${rev + 1}` }, baseRevision: rev });
    for (let i = 4; i < 9; i++) upload(call, pdf(`r${i}`), `r${i}.pdf`);
    expect(call({ action: 'musicHistory' }).backups).toHaveLength(20);
    expect(call({ action: 'portfolioHistory' }).backups).toHaveLength(20);
    expect(call({ action: 'musicHistory' }).backups.every((b) => b.name.startsWith('music-catalog-'))).toBe(true);
    expect(call({ action: 'portfolioHistory' }).backups.every((b) => b.name.startsWith('portfolio-'))).toBe(true);
    const kept = gs.drive.children(gs.props.get('BACKUPS_FOLDER_ID'));
    expect(kept.filter((f) => f.appProperties.kind === 'resume-backup').map((f) => f.appProperties.name)).toEqual(['r7.pdf', 'r6.pdf', 'r5.pdf', 'r4.pdf', 'r3.pdf']);
    expect(kept.filter((f) => f.appProperties.kind === 'music-backup')).toHaveLength(20);
    expect(kept.filter((f) => f.appProperties.kind === 'portfolio-backup')).toHaveLength(20);
    const trashed = [...gs.drive.files.values()].filter((f) => f.trashed);
    expect(trashed.filter((f) => f.appProperties?.kind === 'resume-backup').map((f) => f.appProperties.name).sort()).toEqual(['r0.pdf', 'r1.pdf', 'r2.pdf']);
    expect(trashed.filter((f) => f.appProperties?.kind === 'music-backup')).toHaveLength(4);
    expect(trashed.filter((f) => f.appProperties?.kind === 'portfolio-backup')).toHaveLength(4);
    expect(call({ action: 'musicRestore', id: kept.find((f) => f.appProperties.kind === 'resume-backup').id, baseRevision: 25 })).toEqual({ ok: false, error: 'missing' });
  });

  it('backups without appProperties are told apart by name', () => {
    const { gs, call } = setup();
    for (let i = 0; i < 7; i++) upload(call, pdf(`r${i}`), `r${i}.pdf`);
    for (let rev = 0; rev < 3; rev++) call({ action: 'musicSave', catalog: catalog(), baseRevision: rev });
    for (const f of gs.drive.children(gs.props.get('BACKUPS_FOLDER_ID'))) f.appProperties = undefined;
    expect(call({ action: 'musicHistory' }).backups.map((b) => b.revision)).toEqual([2, 1]);
    upload(call, pdf('last'));
    const live = gs.drive.children(gs.props.get('BACKUPS_FOLDER_ID'));
    expect(live.filter((f) => f.name.startsWith('resume-'))).toHaveLength(5);
    expect(live.filter((f) => f.name.startsWith('music-catalog-'))).toHaveLength(2);
  });
});

describe('devicesHub', () => {
  const HUB = 'wss://example.ngrok-free.app/fs/ui';

  it('hands the hub URL to a logged-in page only', () => {
    const { gs, call } = setup({ props: { DEVICES_HUB_URL: HUB } });
    expect(call({ action: 'devicesHub' })).toEqual({ ok: true, url: HUB });
    expect(gs.post({ action: 'devicesHub' })).toEqual({ ok: false, error: 'invalid' });
    expect(gs.post({ action: 'devicesHub', token: 'a.b.c' })).toEqual({ ok: false, error: 'invalid' });
  });

  it('trims the property and says not-configured when it is empty or missing', () => {
    expect(setup({ props: { DEVICES_HUB_URL: `  ${HUB}\n` } }).call({ action: 'devicesHub' })).toEqual({ ok: true, url: HUB });
    expect(setup({ props: { DEVICES_HUB_URL: '   ' } }).call({ action: 'devicesHub' })).toEqual({ ok: false, error: 'not-configured' });
    expect(setup().call({ action: 'devicesHub' })).toEqual({ ok: false, error: 'not-configured' });
  });

  it('an expired token is refused', () => {
    const clock = { now: 1_700_000_000_000 };
    const { call } = setup({ clock, props: { DEVICES_HUB_URL: HUB } });
    clock.now += SESSION + 1;
    expect(call({ action: 'devicesHub' })).toEqual({ ok: false, error: 'expired' });
  });
});

it('with PROXY_KEY only the proxy is answered, and wrong passwords count per visitor', () => {
  const gs = loadAdminScript({ password: PASSWORD });
  gs.props.set('PROXY_KEY', 'proxy-key');
  const via = (body, v = 'a'.repeat(16)) => gs.post(body, { k: 'proxy-key', v });
  const login = (password, v) => via({ action: 'login', password }, v);
  // Without the key, or with a wrong one, nothing is answered: no login, no ping, no status.
  for (const params of [{}, { k: 'wrong' }, { k: '' }]) {
    expect(gs.get(params).error).toBe('bad-request');
    expect(gs.post({ action: 'ping' }, params).error).toBe('bad-request');
    expect(gs.post({ action: 'login', password: PASSWORD }, params).error).toBe('bad-request');
  }
  // Ten wrong passwords lock that visitor only.
  for (let i = 0; i < 10; i++) expect(login('nope').error).toBe('wrong-password');
  expect(login(PASSWORD).error).toBe('locked');
  expect(login(PASSWORD, 'b'.repeat(16)).ok).toBe(true);
  // Everyone together: 300.
  for (let i = 0; i < 300; i++) login('nope', String(i).padStart(16, '0'));
  expect(login(PASSWORD, 'c'.repeat(16)).error).toBe('locked');
});
