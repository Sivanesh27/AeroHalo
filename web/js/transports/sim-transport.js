/** In-browser simulation transport: a virtual ESP32 running in this tab. */
import { SimulatedDevice } from '../core/simulated-device.js';

export class SimTransport {
  constructor() {
    this.label = 'Simulation (in this browser)';
    this.onMessage = () => {};
    this.onState = () => {};
  }
  async connect() {
    this.device = new SimulatedDevice({ id: 'AH-SIM', onMessage: (m) => this.onMessage(structuredClone(m)) });
    let last = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now();
      this.device.tick((now - last) / 1000);
      last = now;
    }, 50);
    this.onState('connected');
  }
  send(obj) { setTimeout(() => this.device?.handle(obj), 0); }
  async close() { clearInterval(this.timer); this.device = null; }
}
