/**
 * End-to-end test of the hardware path without hardware:
 *   server  <-  virtual ESP32 (same protocol as the firmware)
 *   server  <-  dashboard client (subscribes with ID + key, sends commands)
 * Run: node tests/relay-e2e.test.mjs   (requires `npm install` in server/)
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'server', 'package.json'));
const WebSocket = require('ws');
const PORT = 18000 + Math.floor(Math.random() * 1000);
const BASE = `http://localhost:${PORT}`;
let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); if (!ok) failures++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn(process.execPath, ['server/src/index.js'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'pipe' });
const device = () => spawn(process.execPath, ['server/src/tools/virtual-device.js', '--server', BASE, '--id', 'AH-E2E001', '--key', 'k3y12345'], { cwd: root, stdio: 'pipe' });
let dev;

function client(id, key) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://localhost:${PORT}/ws/client`);
    const seen = { tel: 0, msgs: [] };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'sub', id, key })));
    ws.on('message', (b) => { const m = JSON.parse(b); seen.msgs.push(m); if (m.t === 'tel') { seen.tel++; seen.last = m; } });
    resolve({ ws, seen, send: (o) => ws.send(JSON.stringify(o)) });
  });
}

try {
  await wait(1200);
  const h = await (await fetch(`${BASE}/api/health`)).json();
  check('Health endpoint', h.ok === true, JSON.stringify(h));
  const page = await fetch(`${BASE}/`);
  check('Web app served', page.status === 200 && (await page.text()).includes('AeroHalo'));

  dev = device();
  await wait(1500);
  const c = await client('AH-E2E001', 'k3y12345');
  await wait(1200);
  check('Client subscribed', c.seen.msgs.some((m) => m.t === 'sub-ok' && m.online), JSON.stringify(c.seen.msgs.find((m) => m.t === 'sub-ok')));
  check('Telemetry relayed', c.seen.tel >= 3, `${c.seen.tel} frames`);
  c.send({ t: 'cmd', id: 1, c: 'power', on: true });
  c.send({ t: 'cmd', id: 2, c: 'speed', v: 75 });
  await wait(1000);
  const acks = c.seen.msgs.filter((m) => m.t === 'ack');
  check('Commands acknowledged', acks.length >= 2 && acks.every((a) => a.ok), JSON.stringify(acks));
  check('Device obeys (power on, manual 75 %)', c.seen.last?.power === true && c.seen.last?.speedSet === 75);

  const bad = await client('AH-E2E001', 'wrong');
  await wait(600);
  check('Wrong pairing key rejected', bad.seen.msgs.some((m) => m.t === 'error'));

  dev.kill(); await wait(800);
  check('Device offline notified', c.seen.msgs.some((m) => m.t === 'device' && m.online === false));
  dev = device(); await wait(2000);
  check('Device reconnect notified', c.seen.msgs.filter((m) => m.t === 'device' && m.online === true).length >= 1);

  const demo = await client('AH-DEMO', 'demo');
  await wait(1200);
  check('Shared demo device streams', demo.seen.tel >= 3);

  const a = await (await fetch(`${BASE}/api/assistant`, { method: 'POST', body: JSON.stringify({ question: 'How does the Coanda effect help?', telemetry: c.seen.last }) })).json();
  check("Assistant answers (trained model)", typeof a.answer === "string" && a.answer.length > 50 && a.intent === "coanda", `${a.source} ${a.intent} ${a.confidence}`);
  for (const x of [c, bad, demo]) x.ws.close();
} catch (e) {
  check('No exception', false, e.stack);
} finally {
  dev?.kill(); server.kill();
}
console.log(failures ? `\n${failures} FAILED` : '\nAll end-to-end checks passed');
process.exit(failures ? 1 : 0);
