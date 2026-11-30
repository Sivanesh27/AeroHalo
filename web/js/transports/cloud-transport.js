/**
 * Cloud transport: browser <-> AeroHalo relay server <-> ESP32.
 * Works from any device on any network; the fan dials out to the server,
 * so no port-forwarding or same-network requirement.
 */
export class CloudTransport {
  constructor({ server, id, key }) {
    this.server = server;
    this.id = (id || '').trim().toUpperCase();
    this.key = (key || '').trim();
    this.label = `Cloud relay -> ${this.id}`;
    this.onMessage = () => {};
    this.onState = () => {};
    this.closed = false;
    this.retry = 0;
  }

  wsUrl() {
    const base = this.server.replace(/\/+$/, '');
    return base.replace(/^http/, 'ws') + '/ws/client';
  }

  connect() {
    if (!this.id) return Promise.reject(new Error('Enter the Device ID'));
    return new Promise((resolve, reject) => {
      let settled = false;
      const open = () => {
        const ws = new WebSocket(this.wsUrl());
        this.ws = ws;
        ws.onopen = () => { this.retry = 0; ws.send(JSON.stringify({ t: 'sub', id: this.id, key: this.key })); };
        ws.onmessage = (ev) => {
          let m; try { m = JSON.parse(ev.data); } catch { return; }
          if (m.t === 'sub-ok') {
            this.onState(m.online ? 'connected' : 'waiting-device', m.online ? '' : 'Device offline - waiting for it to connect');
            if (!settled) { settled = true; resolve(); }
            return;
          }
          if (m.t === 'error' && !settled) { settled = true; this.closed = true; ws.close(); reject(new Error(m.msg)); return; }
          this.onMessage(m);
        };
        ws.onerror = () => {};
        ws.onclose = () => {
          if (this.closed) return;
          if (!settled) { settled = true; reject(new Error('Cannot reach server ' + this.server + ' (it may be waking up - try again in 30 s)')); return; }
          this.onState('connecting', 'Connection lost - reconnecting');
          const wait = Math.min(15000, 1000 * 2 ** this.retry++);
          this.reconnectTimer = setTimeout(open, wait);
        };
      };
      open();
    });
  }

  send(obj) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  async close() { this.closed = true; clearTimeout(this.reconnectTimer); this.ws?.close(); }
}
