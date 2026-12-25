import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { loadAppsScript } from './gas-runtime.mjs';

const HOUR = 3_600_000;
const SESSION = 12 * HOUR;
const login = (gs, password) => gs.post({ action: 'login', app: 'drop', password });
const check = (gs, token) => gs.post({ action: 'check', app: 'drop', token });

test('GET lists the apps that have a password', () => {
  assert.deepEqual(loadAppsScript({ passwords: { drop: 'secret-pass' } }).get(), { ok: true, service: 'apps-gate', apps: ['drop'], mimeType: 'application/json' });
  assert.deepEqual(loadAppsScript().get().apps, []);
  assert.deepEqual(loadAppsScript({ passwords: { 'my-app': 'x', drop: 'y' } }).get().apps, ['drop', 'my-app']);
});

test('right password gives a 12-hour token that checks out', () => {
  const clock = { now: 1_700_000_000_000 };
  const gs = loadAppsScript({ passwords: { drop: 'secret-pass' }, clock });
  const res = login(gs, 'secret-pass');
  assert.equal(res.ok, true);
  assert.equal(res.ttl, SESSION);
  assert.match(res.token, /^\d+\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{43}$/);
  assert.ok(!res.token.includes('secret-pass'));
  assert.deepEqual(check(gs, res.token), { ok: true, ttl: SESSION, mimeType: 'application/json' });
  clock.now += SESSION - 1000;
  assert.equal(check(gs, res.token).ttl, 1000);
});

test('wrong, empty and missing passwords are refused', () => {
  const gs = loadAppsScript({ passwords: { drop: 'secret-pass' } });
  for (const pw of ['secret-pas', 'Secret-pass', 'secret-pass ', '', undefined]) {
    assert.deepEqual(gs.post({ action: 'login', app: 'drop', password: pw }), { ok: false, error: 'wrong', mimeType: 'application/json' }, String(pw));
  }
});

test('no password property → not-configured, and checks fail', () => {
  const gs = loadAppsScript();
  assert.equal(login(gs, 'anything').error, 'not-configured');
  assert.equal(check(gs, '1.2.3').error, 'invalid');
});

test('the token ends after 12 hours', () => {
  const clock = { now: 1_700_000_000_000 };
  const gs = loadAppsScript({ passwords: { drop: 'secret-pass' }, clock });
  const { token } = login(gs, 'secret-pass');
  clock.now += SESSION;
  assert.equal(check(gs, token).error, 'expired');
});

test('an edited or made-up token is invalid', () => {
  const gs = loadAppsScript({ passwords: { drop: 'secret-pass' } });
  const { token } = login(gs, 'secret-pass');
  const [exp, version, sig] = token.split('.');
  for (const bad of [
    `${Number(exp) + SESSION}.${version}.${sig}`, // longer expiry
    `${exp}.${version}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`, // one character changed
    `${exp}.${version}`,
    '',
    'not a token',
  ]) {
    assert.equal(check(gs, bad).error, 'invalid', bad);
  }
  // A token signed by another deployment (different secret) is invalid too.
  const other = loadAppsScript({ passwords: { drop: 'secret-pass' } });
  assert.equal(check(other, token).error, 'invalid');
});

test('changing a password ends existing tokens and the new one works', () => {
  const gs = loadAppsScript({ passwords: { drop: 'old-password' } });
  const { token } = login(gs, 'old-password');
  gs.props.set('PASSWORD_DROP', 'new-password');
  assert.equal(check(gs, token).error, 'changed');
  assert.equal(login(gs, 'old-password').error, 'wrong');
  assert.equal(check(gs, login(gs, 'new-password').token).ok, true);
});

test('the signing secret is made once and kept', () => {
  const gs = loadAppsScript({ passwords: { drop: 'secret-pass' } });
  assert.equal(gs.props.get('SIGNING_SECRET'), undefined);
  const first = login(gs, 'secret-pass').token;
  const secret = gs.props.get('SIGNING_SECRET');
  assert.ok(secret.length >= 96);
  login(gs, 'secret-pass');
  assert.equal(gs.props.get('SIGNING_SECRET'), secret);
  assert.equal(check(gs, first).ok, true);
});

test('after 30 wrong passwords every login waits 10 minutes', () => {
  const clock = { now: 1_700_000_000_000 };
  const gs = loadAppsScript({ passwords: { drop: 'secret-pass' }, clock });
  for (let i = 0; i < 30; i++) assert.equal(login(gs, `guess-${i}`).error, 'wrong');
  assert.equal(login(gs, 'guess-x').error, 'too-many');
  assert.equal(login(gs, 'secret-pass').error, 'too-many');
  clock.now += 600_000;
  assert.equal(login(gs, 'secret-pass').ok, true);
});

test('a right password resets the wrong-password count', () => {
  const gs = loadAppsScript({ passwords: { drop: 'secret-pass' } });
  for (let i = 0; i < 29; i++) login(gs, 'nope');
  assert.equal(login(gs, 'secret-pass').ok, true);
  for (let i = 0; i < 29; i++) assert.equal(login(gs, 'nope').error, 'wrong');
});

test('ping and bad requests', () => {
  const gs = loadAppsScript({ passwords: { drop: 'secret-pass' } });
  assert.equal(gs.post({ action: 'ping' }).ok, true);
  for (const body of ['not json', 'null', '"text"', '{}', '{"action":"delete"}', '{"action":"login","password":"secret-pass"}', '{"action":"login","app":"../x","password":"p"}', '{"action":"login","app":"SIGNING_SECRET","password":"p"}']) {
    assert.equal(gs.post(body).error, 'bad-request', body);
  }
});

test('every app has its own password, token and wrong-password count', () => {
  const gs = loadAppsScript({ passwords: { drop: 'drop-pass', editor: 'editor-pass' } });
  const as = (app, body) => gs.post({ ...body, app });
  assert.equal(as('drop', { action: 'login', password: 'editor-pass' }).error, 'wrong');
  assert.equal(as('files', { action: 'login', password: 'drop-pass' }).error, 'not-configured');
  const { token } = as('drop', { action: 'login', password: 'drop-pass' });
  assert.equal(as('drop', { action: 'check', token }).ok, true);
  assert.equal(as('editor', { action: 'check', token }).error, 'invalid');
  // Changing one app's password leaves the others signed in.
  const editor = as('editor', { action: 'login', password: 'editor-pass' }).token;
  gs.props.set('PASSWORD_DROP', 'new');
  assert.equal(as('drop', { action: 'check', token }).error, 'changed');
  assert.equal(as('editor', { action: 'check', token: editor }).ok, true);
  // Guessing at one app doesn't lock the other.
  for (let i = 0; i < 30; i++) as('drop', { action: 'login', password: 'nope' });
  assert.equal(as('drop', { action: 'login', password: 'new' }).error, 'too-many');
  assert.equal(as('editor', { action: 'login', password: 'editor-pass' }).ok, true);
});

test('two apps with the same password still cannot use each other’s token', () => {
  const gs = loadAppsScript({ passwords: { drop: 'same', editor: 'same' } });
  const { token } = gs.post({ action: 'login', app: 'drop', password: 'same' });
  assert.equal(gs.post({ action: 'check', app: 'editor', token }).error, 'invalid');
});

test('an app’s bundle key comes only with its own password or token', () => {
  const master = 'k'.repeat(43);
  const gs = loadAppsScript({ passwords: { drop: 'secret-pass', editor: 'editor-pass' }, bundleKey: master });
  const res = login(gs, 'secret-pass');
  // Same derivation as appKey() in the private apps repo's tools/encrypt-app.mjs.
  assert.equal(res.key, createHmac('sha256', master).update('bundle:drop').digest('base64url'));
  assert.match(res.key, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(check(gs, res.token).key, res.key);
  assert.equal(login(gs, 'nope').key, undefined);
  assert.equal(check(gs, `${res.token}x`).key, undefined);
  const other = gs.post({ action: 'login', app: 'editor', password: 'editor-pass' });
  assert.notEqual(other.key, res.key);
  assert.ok(!JSON.stringify([res, other]).includes(master));
  // Without BUNDLE_KEY nothing extra is sent.
  const plain = loadAppsScript({ passwords: { drop: 'secret-pass' } });
  assert.equal('key' in login(plain, 'secret-pass'), false);
});

test('with PROXY_KEY only the proxy is answered, and wrong passwords count per visitor', () => {
  const gs = loadAppsScript({ passwords: { drop: 'secret-pass' } });
  gs.props.set('PROXY_KEY', 'proxy-key');
  const via = (body, v = 'a'.repeat(16)) => gs.post(body, { k: 'proxy-key', v });
  const login = (password, v) => via({ action: 'login', app: 'drop', password }, v);
  // Without the key, or with a wrong one, nothing is answered: no login, no ping, no status.
  for (const params of [{}, { k: 'wrong' }, { k: '' }]) {
    assert.equal(gs.get(params).error, 'bad-request');
    assert.equal(gs.post({ action: 'ping' }, params).error, 'bad-request');
    assert.equal(gs.post({ action: 'login', app: 'drop', password: 'secret-pass' }, params).error, 'bad-request');
  }
  // Ten wrong passwords lock that visitor only.
  for (let i = 0; i < 10; i++) assert.equal(login('nope').error, 'wrong');
  assert.equal(login('secret-pass').error, 'too-many');
  assert.equal(login('secret-pass', 'b'.repeat(16)).ok, true);
  // Everyone together: 300.
  for (let i = 0; i < 300; i++) login('nope', String(i).padStart(16, '0'));
  assert.equal(login('secret-pass', 'c'.repeat(16)).error, 'too-many');
});
