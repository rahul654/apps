// Local stand-in for the deployed Apps Script, running the real gate/apps-script.gs, for
// trying the password gate in a browser without deploying anything:
//
//   GATE_PASSWORDS=drop=test-1,editor=test-2 node gate/mock-server.mjs     → http://localhost:4335/exec
//
// Then build, set GATE_URL in _site/gate/config.js (the built copy) to that URL and run
// `npm run preview`. Like Apps Script it answers GET and POST with CORS allowed for any origin
// and doesn't answer OPTIONS preflights. Env: PORT (4335), GATE_PASSWORDS (app=password pairs),
// GATE_BUNDLE_KEY (the master key the encrypted apps were published with; unset = none).
// Every reply is delayed by DELAY_MS (default 300) to feel like the real thing.
import { createServer } from 'node:http';
import { loadAppsScript } from './gas-runtime.mjs';

const PORT = Number(process.env.PORT) || 4335;
const DELAY_MS = Number(process.env.DELAY_MS ?? 300);
const pairs = (text) => Object.fromEntries((text ?? '').split(',').filter(Boolean).map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]));
const gs = loadAppsScript({ passwords: pairs(process.env.GATE_PASSWORDS), bundleKey: process.env.GATE_BUNDLE_KEY });

createServer((req, res) => {
  const send = (status, body) =>
    setTimeout(() => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(body);
    }, DELAY_MS);
  if (new URL(req.url, 'http://x').pathname !== '/exec') return send(404, '{"error":"not found"}');
  if (req.method === 'GET') {
    const { mimeType, ...reply } = gs.get();
    return send(200, JSON.stringify(reply));
  }
  if (req.method !== 'POST') return send(405, '{"error":"method"}');
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const { mimeType, ...reply } = gs.post(body);
    send(200, JSON.stringify(reply));
  });
}).listen(PORT, () => console.log(`Mock Apps Script: http://localhost:${PORT}/exec`));

// Lets a test change passwords while running: kill -USR2 <pid> applies GATE_PASSWORDS_NEXT.
process.on('SIGUSR2', () => {
  for (const [app, password] of Object.entries(pairs(process.env.GATE_PASSWORDS_NEXT))) gs.props.set(`PASSWORD_${app.toUpperCase().replace(/-/g, '_')}`, password);
  console.log('Passwords changed.');
});
