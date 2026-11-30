/**
 * Bluetooth Low Energy transport (Web Bluetooth).
 * Uses the Nordic UART Service layout: write JSON lines to RX, receive
 * newline-delimited JSON notifications on TX. Works in Chrome / Edge on
 * Android, Windows, macOS, ChromeOS and Linux (iOS: use the Bluefy browser).
 */
export const NUS_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const NUS_RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'; // write (client -> fan)
export const NUS_TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'; // notify (fan -> client)

export class BleTransport {
  constructor() {
    this.label = 'Bluetooth';
    this.onMessage = () => {};
    this.onState = () => {};
    this.buf = '';
    this.queue = Promise.resolve();
  }

  static supported() { return typeof navigator !== 'undefined' && !!navigator.bluetooth; }

  async connect() {
    if (!BleTransport.supported()) throw new Error('This browser has no Web Bluetooth. Use Chrome or Edge (Android/Windows/Mac), or Bluefy on iPhone.');
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'AeroHalo' }],
      optionalServices: [NUS_SERVICE],
    });
    this.label = 'Bluetooth -> ' + this.device.name;
    this.device.addEventListener('gattserverdisconnected', () => { if (!this.closed) this.onState('disconnected', 'Bluetooth link lost'); });
    const server = await this.device.gatt.connect();
    const svc = await server.getPrimaryService(NUS_SERVICE);
    this.rx = await svc.getCharacteristic(NUS_RX);
    this.tx = await svc.getCharacteristic(NUS_TX);
    const dec = new TextDecoder();
    this.tx.addEventListener('characteristicvaluechanged', (e) => {
      this.buf += dec.decode(e.target.value);
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        if (line) { try { this.onMessage(JSON.parse(line)); } catch { /* partial */ } }
      }
      if (this.buf.length > 8000) this.buf = '';
    });
    await this.tx.startNotifications();
    this.onState('connected');
  }

  send(obj) {
    const data = new TextEncoder().encode(JSON.stringify(obj) + '\n');
    // serialise writes; chunk to stay under any negotiated MTU
    this.queue = this.queue.then(async () => {
      for (let i = 0; i < data.length; i += 180) {
        const chunk = data.slice(i, i + 180);
        if (this.rx.writeValueWithResponse) await this.rx.writeValueWithResponse(chunk);
        else await this.rx.writeValue(chunk);
      }
    }).catch((e) => console.warn('BLE write failed', e));
  }

  async close() { this.closed = true; try { this.device?.gatt?.disconnect(); } catch { /* ignore */ } }
}
