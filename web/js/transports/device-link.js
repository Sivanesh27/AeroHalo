/**
 * DeviceLink: one interface for every way of reaching an AeroHalo.
 *
 *   sim    -> SimulatedDevice running in this browser tab
 *   cloud  -> AeroHalo relay server (Render) -> ESP32 anywhere in the world
 *   ble    -> Web Bluetooth straight to the ESP32 (no network needed)
 *   wifi   -> WebSocket straight to the ESP32 on the same network
 *
 * Every transport carries the same JSON messages (docs/PROTOCOL.md), so the
 * UI code never changes when you swap the simulation for real hardware.
 */
import { SimTransport } from './sim-transport.js';
import { CloudTransport } from './cloud-transport.js';
import { BleTransport } from './ble-transport.js';
import { WifiTransport } from './wifi-transport.js';

const FACTORIES = { sim: SimTransport, cloud: CloudTransport, ble: BleTransport, wifi: WifiTransport };

export class DeviceLink {
  constructor() {
    this.listeners = {};
    this.transport = null;
    this.kind = null;
    this.state = 'disconnected';     // disconnected | connecting | connected | waiting-device
    this.info = null;                // last hello
    this.last = null;                // last telemetry
    this.nextId = 1;
    this.pending = new Map();
  }

  on(type, fn) { (this.listeners[type] ||= new Set()).add(fn); return () => this.listeners[type].delete(fn); }
  fire(type, data) { this.listeners[type]?.forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } }); }

  async connect(kind, opts = {}) {
    await this.disconnect();
    const T = FACTORIES[kind];
    if (!T) throw new Error('Unknown transport ' + kind);
    this.kind = kind;
    this.setState('connecting');
    const t = new T(opts);
    this.transport = t;
    t.onMessage = (m) => this.receive(m);
    t.onState = (s, detail) => { if (this.transport === t) this.setState(s, detail); };
    try {
      await t.connect();
    } catch (e) {
      if (this.transport === t) { this.transport = null; this.setState('disconnected', e.message); }
      throw e;
    }
    this.sendRaw({ t: 'hello?' });
    return t;
  }

  async disconnect() {
    const t = this.transport;
    this.transport = null;
    this.info = null; this.last = null;
    if (t) { try { await t.close(); } catch { /* ignore */ } }
    for (const [, p] of this.pending) p.reject(new Error('disconnected'));
    this.pending.clear();
    this.setState('disconnected');
  }

  setState(s, detail) { this.state = s; this.fire('state', { state: s, kind: this.kind, detail, label: this.transport?.label }); }

  receive(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'hello': this.info = m; this.fire('hello', m); break;
      case 'tel':
        this.last = m;
        if (this.state !== 'connected') this.setState('connected');
        this.fire('tel', m); break;
      case 'evt': this.fire('evt', m); break;
      case 'ack': {
        const p = this.pending.get(m.id);
        if (p) { this.pending.delete(m.id); clearTimeout(p.timer); m.ok ? p.resolve(m) : p.reject(new Error(m.err || 'rejected')); }
        this.fire('ack', m); break;
      }
      case 'device': // relay: device online/offline
        this.setState(m.online ? 'connected' : 'waiting-device', m.online ? '' : 'Device offline - waiting for it to connect');
        this.fire('device', m); break;
      case 'error': this.fire('error', m); break;
      default: this.fire(m.t, m);
    }
  }

  sendRaw(obj) { this.transport?.send(obj); }

  /** Send a command; resolves on device ack. */
  command(c, args = {}) {
    if (!this.transport) return Promise.reject(new Error('Not connected'));
    const id = this.nextId++;
    const msg = { t: 'cmd', id, c, ...args };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('No reply from device')); }, 4000);
      this.pending.set(id, { resolve, reject, timer });
      this.transport.send(msg);
    });
  }

  get isSim() { return this.kind === 'sim' || !!this.last?.sim; }
}
