// Local stand-in for the deployed apps-admin Apps Script, for trying the pages without Google:
//   ADMIN_PASSWORD=test-pass npm run mock -- --seed ../music/src/data/catalog.json \
//     --seed-portfolio ../portfolio/src/data/content.json   (port 4339)
// GET/POST /exec runs the real Code.gs (runtime.mjs) against an in-memory Drive, so everything is
// lost when it stops. --seed <catalog.json> saves that song list as music revision 1 at start;
// --seed-portfolio <content.json> saves that file as portfolio revision 1.
// PORT (or ADMIN_MOCK_PORT) changes the port; ADMIN_MOCK_DELAY_MS (default 250) slows every call down like
// Apps Script does. `kill -USR2 <pid>` changes the password to ADMIN_PASSWORD_NEXT (default
// "next-pass"), which signs every device out.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { loadAdminScript } from './runtime.mjs';

const PORT = Number(process.env.PORT || process.env.ADMIN_MOCK_PORT || 4339);
const DELAY = Number(process.env.ADMIN_MOCK_DELAY_MS ?? 250);
const PASSWORD = process.env.ADMIN_PASSWORD || 'test-pass';
const out = (line) => process.stdout.write(`${line}\n`);

const gs = loadAdminScript({ password: PASSWORD });

/** Saves the JSON file given after `flag` (if present) through `action` as revision 1. */
function seed(flag, action, field) {
  const at = process.argv.indexOf(flag);
  if (at < 0) return;
  const file = process.argv[at + 1];
  if (!file) throw new Error(`${flag} needs a JSON file path`);
  const data = JSON.parse(readFileSync(resolve(file), 'utf8'));
  const { token } = gs.post({ action: 'login', password: PASSWORD });
  const reply = gs.post({ action, token, [field]: data, baseRevision: 0 });
  if (!reply.ok) throw new Error(`${flag} failed: ${reply.error}${reply.message ? ` (${reply.message})` : ''}`);
  out(`seeded ${file} as ${field} revision ${reply.revision}`);
}

seed('--seed', 'musicSave', 'catalog');
seed('--seed-portfolio', 'portfolioSave', 'content');

process.on('SIGUSR2', () => {
  gs.props.set('ADMIN_PASSWORD', process.env.ADMIN_PASSWORD_NEXT || 'next-pass');
  out('password changed');
});

const CORS = { 'Access-Control-Allow-Origin': '*' };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const send = (code, headers, body) => {
    res.writeHead(code, { ...CORS, ...headers });
    res.end(body);
  };
  if (url.pathname !== '/exec') return send(404, { 'Content-Type': 'text/plain' }, 'not found');
  await new Promise((r) => setTimeout(r, DELAY));
  if (req.method === 'GET') return send(200, { 'Content-Type': 'application/json' }, JSON.stringify(gs.get()));
  if (req.method !== 'POST') return send(405, {}, '');
  const chunks = [];
  try {
    for await (const c of req) chunks.push(c);
  } catch {
    return; // the browser gave up on the request: nothing to answer
  }
  const body = Buffer.concat(chunks).toString('utf8');
  const reply = gs.post(body);
  let action = '?';
  try {
    action = JSON.parse(body).action;
  } catch {
    // not JSON: logged as "?"
  }
  out(`${new Date().toISOString().slice(11, 19)} ${action} → ${reply.ok ? 'ok' : reply.error}${reply.revision !== undefined ? ` r${reply.revision}` : ''}`);
  return send(200, { 'Content-Type': 'application/json' }, JSON.stringify(reply));
}).listen(PORT, () => out(`Mock apps-admin Apps Script on http://localhost:${PORT}/exec (pid ${process.pid})`));
