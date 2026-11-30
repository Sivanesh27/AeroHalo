/**
 * Local Wi-Fi transport: WebSocket straight to the ESP32 (port 81).
 * Note: browsers block ws:// from an https:// page (mixed content). Use this
 * when the dashboard is opened over http (e.g. `npm start` on your laptop, or
 * the page served by the fan itself at http://aerohalo.local). From the
 * hosted https site use Cloud or Bluetooth instead.
 */
export class WifiTransport {
  constructor({ host }) {
    this.host = (host || 'aerohalo.local').replace(/^wss?:\/\//, '').replace(/\/.*$/, '');
    this.label = 'Local Wi-Fi -> ' + this.host;
    this.onMessage = () => {};
    this.onState = () => {};
  }
  connect() {
    if (typeof location !== 'undefined' && location.protocol === 'https:') {
      return Promise.reject(new Error('Your browser blocks direct ws:// links from this secure (https) page. Use Cloud or Bluetooth here, or open http://' + this.host + ' for the fan\'s own local page.'));
    }
    const url = `ws://${this.host.includes(':') ? this.host : this.host + ':81'}/`;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      let opened = false;
      const t = setTimeout(() => { if (!opened) { ws.close(); reject(new Error('No answer from ' + url)); } }, 6000);
      ws.onopen = () => { opened = true; clearTimeout(t); this.onState('connected'); resolve(); };
      ws.onmessage = (ev) => { try { this.onMessage(JSON.parse(ev.data)); } catch { /* ignore */ } };
      ws.onclose = () => { if (opened && !this.closed) this.onState('disconnected', 'Wi-Fi link closed'); };
      ws.onerror = () => { if (!opened) { clearTimeout(t); reject(new Error('Cannot reach ' + url)); } };
    });
  }
  send(obj) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  async close() { this.closed = true; this.ws?.close(); }
}
