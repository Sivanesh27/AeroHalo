/** Connection dialog: Simulation / Cloud / Bluetooth / Local Wi-Fi. */
import { h, $, $$, storage, store, toast } from './dom.js';
import { serverUrl, setServerUrl } from '../config.js';
import { BleTransport } from '../transports/ble-transport.js';

export class ConnectDialog {
  constructor(link) {
    this.link = link;
    this.kind = storage('lastKind', 'sim');
    this.saved = storage('conn', { id: '', key: '', host: 'aerohalo.local' });
    $('#connPill').onclick = () => this.open();
    $('#connClose').onclick = () => this.close();
    $('#connModal').addEventListener('click', (e) => { if (e.target.id === 'connModal') this.close(); });
    $$('#connOptions .conn-opt').forEach((b) => { b.onclick = () => this.pick(b.dataset.kind); });
    $('#connGo').onclick = () => this.go();
    link.on('state', (s) => this.renderPill(s));
  }

  open() { this.pick(this.link.kind || this.kind); $('#connModal').classList.add('open'); $('#connMsg').replaceChildren(); }
  close() { $('#connModal').classList.remove('open'); }

  pick(kind) {
    this.kind = kind;
    $$('#connOptions .conn-opt').forEach((b) => b.classList.toggle('on', b.dataset.kind === kind));
    const f = $('#connForm');
    const s = this.saved;
    f.replaceChildren();
    if (kind === 'sim') {
      f.append(h('div.alert.info', 'A virtual AeroHalo runs inside this browser, using the same control and safety code as the ESP32 firmware. Use the Simulation lab on the Dashboard to inject faults.'));
    } else if (kind === 'cloud') {
      this.inServer = h('input', { type: 'url', value: serverUrl(), placeholder: 'https://your-aerohalo.onrender.com' });
      this.inId = h('input', { type: 'text', value: s.id, placeholder: 'AH-1A2B3C', style: { textTransform: 'uppercase' } });
      this.inKey = h('input', { type: 'text', value: s.key, placeholder: '8-character pairing key' });
      f.append(
        h('label.field', 'AeroHalo server', this.inServer),
        h('div.row', { style: { alignItems: 'end' } },
          h('label.field', { style: { flex: 1 } }, 'Device ID (printed on serial monitor / setup page)', this.inId),
          h('label.field', { style: { flex: 1 } }, 'Pairing key', this.inKey)),
        h('div.row',
          h('button.btn', { type: 'button', onclick: () => { this.inId.value = 'AH-DEMO'; this.inKey.value = 'demo'; } }, 'Use the shared demo device'),
          h('small.muted', 'A simulated fan living on the server; everyone sees the same one.')),
        h('div.alert.info', 'The fan connects out to this server over the internet, so your phone or laptop can be on any network, anywhere. Free Render servers sleep when idle; the first connection may take ~30 s.'),
      );
    } else if (kind === 'ble') {
      f.append(BleTransport.supported()
        ? h('div.alert.info', 'Power the fan, stay within ~10 m, press Connect and choose "AeroHalo-XXXX" from the list. No Wi-Fi or internet needed.')
        : h('div.alert', 'This browser has no Web Bluetooth. Use Chrome or Edge on Android, Windows, macOS or ChromeOS. On iPhone/iPad use the free "Bluefy" browser.'));
    } else if (kind === 'wifi') {
      this.inHost = h('input', { type: 'text', value: s.host, placeholder: 'aerohalo.local or 192.168.1.50' });
      f.append(h('label.field', 'Fan address (same Wi-Fi network)', this.inHost),
        location.protocol === 'https:'
          ? h('div.alert', 'This page is https, so the browser blocks a direct ws:// link. Open http://aerohalo.local in a new tab for the fan\'s own page, run this app locally over http, or use Cloud / Bluetooth.')
          : h('div.alert.info', 'Connects straight to the fan on port 81. Find the address on the serial monitor or your router.'));
    }
  }

  async go() {
    const msg = $('#connMsg');
    msg.replaceChildren(h('div.alert.info', 'Connecting…'));
    const opts = {};
    if (this.kind === 'cloud') {
      setServerUrl(this.inServer.value);
      Object.assign(opts, { server: serverUrl(), id: this.inId.value, key: this.inKey.value });
      this.saved.id = this.inId.value.trim().toUpperCase(); this.saved.key = this.inKey.value.trim();
    }
    if (this.kind === 'wifi') { opts.host = this.inHost.value.trim(); this.saved.host = opts.host; }
    store('conn', this.saved);
    try {
      await this.link.connect(this.kind, opts);
      store('lastKind', this.kind);
      this.close();
      toast(`Connected: ${this.link.transport?.label || this.kind}`);
    } catch (e) {
      msg.replaceChildren(h('div.alert', e.message || String(e)));
      if (this.kind !== 'sim' && !this.link.transport) {
        // never leave the user with nothing to look at
        await this.link.connect('sim').catch(() => {});
      }
    }
  }

  /** Reconnect on page load to the last choice (Bluetooth needs a click, so it falls back to sim). */
  async auto() {
    const k = storage('lastKind', 'sim');
    if (k === 'cloud' && this.saved.id) {
      try { await this.link.connect('cloud', { server: serverUrl(), id: this.saved.id, key: this.saved.key }); return; } catch (e) { toast('Cloud: ' + e.message + ' – using simulation', 'warn'); }
    }
    if (k === 'wifi' && location.protocol !== 'https:') {
      try { await this.link.connect('wifi', { host: this.saved.host }); return; } catch (e) { toast('Wi-Fi: ' + e.message + ' – using simulation', 'warn'); }
    }
    await this.link.connect('sim');
  }

  renderPill({ state, kind, detail }) {
    const dot = $('#connDot'), txt = $('#connText');
    const names = { sim: 'Simulation', cloud: 'Cloud', ble: 'Bluetooth', wifi: 'Local Wi-Fi' };
    dot.className = 'dot ' + (state === 'connected' ? 'ok' : state === 'disconnected' ? 'bad' : 'wait');
    const id = this.link.info?.id || this.link.last?.id;
    txt.textContent = state === 'connected' ? `${names[kind] || kind}${id && kind !== 'sim' ? ' · ' + id : ''}`
      : state === 'waiting-device' ? `${names[kind]} · waiting for fan` : state === 'connecting' ? 'Connecting…' : 'Disconnected';
    if (detail && state !== 'connected') toast(detail, 'warn');
  }
}
