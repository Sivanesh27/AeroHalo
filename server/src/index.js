/**
 * AeroHalo server
 * ---------------------------------------------------------------
 *  GET  /api/health      uptime check (point UptimeRobot here)
 *  GET  /api/config      public settings for the web app (demo device)
 *  POST /api/assistant   AI assistant (local LLM or knowledge base)
 *  WS   /ws/device       ESP32 devices dial in here
 *  WS   /ws/client       dashboards subscribe to a device here
 *  *    /                serves the web app (web/) so one Render service is enough
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { RelayHub } from './relay-hub.js';
import { Assistant } from './assistant/assistant.js';
import { SimulatedDevice } from '../../web/js/core/simulated-device.js';

const started = Date.now();
const log = (...a) => console.log(new Date().toISOString(), ...a);
const hub = new RelayHub({ maxBytes: config.maxMessageBytes, log });
const assistant = new Assistant(config, log);

/* ---------- shared demo device: a simulated AeroHalo on the server ---------- */
if (config.demoDevice) {
  const demo = new SimulatedDevice({ id: config.demoId });
  hub.registerVirtual(config.demoId, config.demoKey, demo);
  demo.handle({ t: 'cmd', c: 'power', on: true });
  let last = Date.now();
  setInterval(() => { const now = Date.now(); demo.tick((now - last) / 1000); last = now; }, 100);
  // keep the shared demo tidy: undo time-lapse and injected faults after 10 idle minutes
  setInterval(() => {
    const d = hub.devices.get(config.demoId);
    if (d && d.clients.size === 0) {
      demo.simCommand('clearInjections'); demo.simCommand('timeScale', 1);
      demo.handle({ t: 'cmd', c: 'reset' }); demo.handle({ t: 'cmd', c: 'power', on: true });
    }
  }, 10 * 60 * 1000);
  log(`[demo] virtual device ${config.demoId} (key "${config.demoKey}") online`);
}

/* ---------- helpers ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.md': 'text/markdown; charset=utf-8',
};

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
}
function json(res, code, obj) {
  cors(res);
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString()));
    req.on('error', reject);
  });
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.normalize(path.join(config.webDir, urlPath));
  if (!file.startsWith(config.webDir)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) file = path.join(file, 'index.html');
    else if (err) file = path.join(config.webDir, 'index.html'); // SPA fallback
    fs.readFile(file, (e2, data) => {
      if (e2) { res.writeHead(404); return res.end('Not found'); }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=300' });
      res.end(data);
    });
  });
}

/* ---------- HTTP ---------- */
const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); return res.end(); }

  if (pathname === '/api/health' || pathname === '/healthz') {
    return json(res, 200, { ok: true, service: 'aerohalo', uptimeS: Math.round((Date.now() - started) / 1000), ...hub.stats(), assistant: assistant.mode });
  }
  if (pathname === '/api/assistant/status') {
    return json(res, 200, assistant.info());
  }
  if (pathname === '/api/config') {
    return json(res, 200, {
      demo: config.demoDevice ? { id: config.demoId, key: config.demoKey } : null,
      assistant: assistant.mode,
      model: assistant.model,
    });
  }
  if (pathname === '/api/assistant' && req.method === 'POST') {
    try {
      const body = JSON.parse(await readBody(req) || '{}');
      const clientId = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'anon').split(',')[0].trim();
      const out = await assistant.ask({ question: body.question, history: body.history, telemetry: body.telemetry, clientId });
      return json(res, 200, out);
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }
  if (pathname.startsWith('/api/')) return json(res, 404, { error: 'not found' });
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  serveStatic(req, res);
});

hub.attach(server);
server.listen(config.port, () => {
  log(`AeroHalo server on http://localhost:${config.port}`);
  log(`  web app from ${config.webDir}`);
  log(`  assistant: ${assistant.mode}${config.llmUrl ? ' -> ' + config.llmUrl : ''}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { log('shutting down'); server.close(); process.exit(0); });
