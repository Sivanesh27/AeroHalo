/**
 * Relay hub: connects AeroHalo devices to dashboards from anywhere.
 *
 *   ESP32  --wss-->  /ws/device?id=AH-XXXXXX&key=PAIRKEY   (device dials out)
 *   Browser --wss--> /ws/client  then  {"t":"sub","id":"AH-XXXXXX","key":"PAIRKEY"}
 *
 * The hub never interprets fan data; it forwards JSON both ways. A device's
 * pairing key is bound on its first connection (until server restart), so
 * nobody can hijack an ID without the key printed on the device.
 */
import { WebSocketServer } from 'ws';

const ID_RE = /^[A-Z0-9][A-Z0-9-]{2,31}$/;

export class RelayHub {
  constructor({ maxBytes = 16384, log = console.log } = {}) {
    this.devices = new Map();   // id -> { key, conn, hello, last, clients:Set }
    this.maxBytes = maxBytes;
    this.log = log;
    this.wssDevice = new WebSocketServer({ noServer: true, maxPayload: maxBytes });
    this.wssClient = new WebSocketServer({ noServer: true, maxPayload: maxBytes });
    this.wssDevice.on('connection', (ws, req) => this.onDevice(ws, req));
    this.wssClient.on('connection', (ws) => this.onClient(ws));
    this.heartbeat = setInterval(() => this.ping(), 25000);
  }

  attach(server) {
    server.on('upgrade', (req, socket, head) => {
      const { pathname } = new URL(req.url, 'http://x');
      if (pathname === '/ws/device') this.wssDevice.handleUpgrade(req, socket, head, (ws) => this.wssDevice.emit('connection', ws, req));
      else if (pathname === '/ws/client') this.wssClient.handleUpgrade(req, socket, head, (ws) => this.wssClient.emit('connection', ws, req));
      else socket.destroy();
    });
  }

  entry(id) {
    let d = this.devices.get(id);
    if (!d) { d = { key: null, conn: null, hello: null, last: null, clients: new Set() }; this.devices.set(id, d); }
    return d;
  }

  /* ---------------- devices ---------------- */
  onDevice(ws, req) {
    const q = new URL(req.url, 'http://x').searchParams;
    const id = (q.get('id') || '').toUpperCase();
    const key = q.get('key') || '';
    if (!ID_RE.test(id) || key.length < 4 || key.length > 64) { ws.close(4000, 'bad id/key'); return; }
    const d = this.entry(id);
    if (d.key && d.key !== key) { ws.close(4001, 'id registered with another key'); return; }
    d.key = key;
    if (d.conn) { try { d.conn.close(4002, 'replaced'); } catch { /* ignore */ } }
    const conn = { send: (s) => ws.readyState === 1 && ws.send(s), close: (c, r) => ws.close(c, r), ws };
    d.conn = conn;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    this.log(`[hub] device online ${id}`);
    this.broadcast(d, { t: 'device', id, online: true });
    ws.send(JSON.stringify({ t: 'hello?' }));
    ws.on('message', (buf) => this.fromDevice(id, buf.toString()));
    ws.on('close', () => {
      if (d.conn !== conn) return;
      d.conn = null;
      this.log(`[hub] device offline ${id}`);
      this.broadcast(d, { t: 'device', id, online: false });
    });
  }

  /** In-process device (the shared demo simulation). */
  registerVirtual(id, key, device) {
    const d = this.entry(id);
    d.key = key;
    d.conn = { send: (s) => { try { device.handle(JSON.parse(s)); } catch { /* ignore */ } }, close: () => {}, virtual: true };
    device.onMessage = (m) => this.fromDevice(id, JSON.stringify(m));
  }

  fromDevice(id, text) {
    const d = this.devices.get(id);
    if (!d) return;
    let m; try { m = JSON.parse(text); } catch { return; }
    if (m.t === 'hello') d.hello = m;
    if (m.t === 'tel') d.last = m;
    for (const c of d.clients) c.readyState === 1 && c.send(text);
  }

  /* ---------------- clients (dashboards) ---------------- */
  onClient(ws) {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.rate = { t: Date.now(), n: 0 };
    ws.on('message', (buf) => {
      let m; try { m = JSON.parse(buf.toString()); } catch { return; }
      if (m.t === 'sub') return this.subscribe(ws, m);
      if (!ws.devId) return ws.send(JSON.stringify({ t: 'error', msg: 'subscribe first' }));
      // simple rate limit: 25 msgs / s
      const now = Date.now();
      if (now - ws.rate.t > 1000) { ws.rate = { t: now, n: 0 }; }
      if (++ws.rate.n > 25) return;
      const d = this.devices.get(ws.devId);
      if (!d?.conn) {
        if (m.t === 'cmd') ws.send(JSON.stringify({ t: 'ack', id: m.id, ok: false, err: 'Device offline' }));
        return;
      }
      if (m.t === 'cmd' || m.t === 'hello?' || m.t === 'ping') d.conn.send(JSON.stringify(m));
    });
    ws.on('close', () => { if (ws.devId) this.devices.get(ws.devId)?.clients.delete(ws); });
  }

  subscribe(ws, m) {
    const id = String(m.id || '').toUpperCase();
    if (!ID_RE.test(id)) return ws.send(JSON.stringify({ t: 'error', msg: 'Invalid Device ID' }));
    const d = this.entry(id);
    if (d.key && d.key !== String(m.key || '')) return ws.send(JSON.stringify({ t: 'error', msg: 'Wrong pairing key for ' + id }));
    if (!d.key) {
      // device never seen yet: remember the key the client claims; device must match it
      ws.send(JSON.stringify({ t: 'note', msg: 'Device not seen yet; waiting for it to connect' }));
    }
    if (ws.devId) this.devices.get(ws.devId)?.clients.delete(ws);
    ws.devId = id;
    ws.devKey = String(m.key || '');
    d.clients.add(ws);
    ws.send(JSON.stringify({ t: 'sub-ok', id, online: !!d.conn }));
    if (d.hello) ws.send(JSON.stringify(d.hello));
    if (d.last) ws.send(JSON.stringify(d.last));
  }

  broadcast(d, obj) {
    const s = JSON.stringify(obj);
    for (const c of d.clients) {
      // a device that connected later with a different key kicks wrong-key clients
      if (d.key && c.devKey !== d.key) { c.send(JSON.stringify({ t: 'error', msg: 'Wrong pairing key' })); c.close(); d.clients.delete(c); continue; }
      c.readyState === 1 && c.send(s);
    }
  }

  ping() {
    for (const wss of [this.wssDevice, this.wssClient]) {
      for (const ws of wss.clients) {
        if (!ws.isAlive) { ws.terminate(); continue; }
        ws.isAlive = false;
        try { ws.ping(); } catch { /* ignore */ }
      }
    }
  }

  stats() {
    let online = 0, clients = 0;
    for (const d of this.devices.values()) { if (d.conn) online++; clients += d.clients.size; }
    return { devicesOnline: online, clients };
  }
}
