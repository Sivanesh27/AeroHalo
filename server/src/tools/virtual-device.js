#!/usr/bin/env node
/**
 * Virtual hardware: runs the AeroHalo simulation as if it were a real ESP32
 * connecting to the cloud relay. Use it to test the full hardware path
 * (dashboard -> server -> device) before the physical prototype exists.
 *
 *   node src/tools/virtual-device.js --server https://your-app.onrender.com --id AH-TEST01 --key 1234abcd
 */
import WebSocket from 'ws';
import { SimulatedDevice } from '../../../web/js/core/simulated-device.js';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : def;
};
const server = arg('server', 'http://localhost:8080').replace(/\/+$/, '');
const id = arg('id', 'AH-VIRTUAL').toUpperCase();
const key = arg('key', 'virtual');
const url = `${server.replace(/^http/, 'ws')}/ws/device?id=${encodeURIComponent(id)}&key=${encodeURIComponent(key)}`;

const dev = new SimulatedDevice({ id });
let ws = null;
let retry = 0;

function connect() {
  console.log(`connecting to ${url}`);
  ws = new WebSocket(url);
  ws.on('open', () => {
    retry = 0;
    console.log(`online as ${id} (key ${key}). Open the dashboard -> Connect -> Cloud with these values.`);
    ws.send(JSON.stringify(dev.hello()));
  });
  ws.on('message', (buf) => { try { dev.handle(JSON.parse(buf.toString())); } catch { /* ignore */ } });
  ws.on('close', (code, reason) => {
    console.log(`disconnected (${code} ${reason}); retrying`);
    setTimeout(connect, Math.min(15000, 1000 * 2 ** retry++));
  });
  ws.on('error', (e) => console.log('error:', e.message));
}

dev.onMessage = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
let last = Date.now();
setInterval(() => { const now = Date.now(); dev.tick((now - last) / 1000); last = now; }, 100);
connect();
