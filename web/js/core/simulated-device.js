/**
 * SimulatedDevice: a virtual AeroHalo ESP32 + its physical plant.
 * ---------------------------------------------------------------
 * It speaks EXACTLY the same JSON protocol as the real firmware
 * (see docs/PROTOCOL.md). The dashboard cannot tell the difference,
 * which is what makes switching to hardware a one-click change.
 *
 * Extra "sim" commands let you inject faults (blocked filter, imbalance,
 * loose mount, overheating, stall, sensor failure) and move people.
 * Real hardware answers those with { ok:false, err:'unsupported' }.
 *
 * Runs in the browser (in-page simulation) and in Node (server demo device).
 */
import { CONTROL, GEOMETRY, AERO, FIRMWARE_VERSION, PROTOCOL_VERSION, STATUS } from './constants.js';
import { Controller } from './controller.js';
import {
  dcPower, lossFactorFromFilter, noiseEstimate, wallPower, clamp,
} from './physics.js';

const gauss = () => {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

export const THERMAL = {
  C_J_PER_K: 250,       // motor + mount heat capacity
  RTH_K_PER_W: 3.2,     // motor to room
  BLOCKED_RTH_X: 2.4,   // cooling path blocked
  FAULT_EXTRA_W: 20,    // bearing / winding fault friction heat
};

export class SimulatedDevice {
  constructor({ id = 'AH-SIM', onMessage = () => {} } = {}) {
    this.id = id;
    this.onMessage = onMessage;
    this.events = [];
    this.ctrl = new Controller({ onEvent: (e) => this.emit({ ...e, id: this.id, ts: Date.now() }) });
    this.sim = {
      ambientC: 29.5,
      rh: 62,
      gapMm: 4,
      filter: 0.05,       // 0 clean .. 1 fully blocked
      imbalance: 0.0,     // 0 balanced .. 1 severe
      loose: false,
      cooling: false,     // blocked cooling + friction heat
      stall: false,
      sensor: 'none',     // none | sht | ina | mpu | ntc
      people: [{ x: 0.9, y: 0.5 }],
      timeScale: 1,
    };
    this.plant = { rpm: 0, motorC: 29.5, roomC: 29.5, tilt: 0.3, vib: 0, busA: 0, dcW: 0 };
    this.up = 0;
    this.actuators = { motorEnable: false, rpmCmd: 0, vanes: Array(6).fill(CONTROL.VANE_DEFAULT), led: { color: '#000', mode: 'off' } };
    this.lastSensors = null;
    this._acc = 0;
    this._telAcc = 0;
  }

  emit(msg) { this.onMessage(msg); }

  hello() {
    return {
      t: 'hello', id: this.id, fw: FIRMWARE_VERSION, proto: PROTOCOL_VERSION, sim: true,
      caps: { zones: GEOMETRY.ZONES, sim: true, gap: true },
      settings: { ...this.ctrl.settings },
    };
  }

  /* ---------------- incoming messages ---------------- */
  handle(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'hello?' || msg.t === 'ping') { this.emit(msg.t === 'ping' ? { t: 'pong', ts: Date.now() } : this.hello()); return; }
    if (msg.t !== 'cmd') return;
    let res;
    if (msg.c === 'sim') res = this.simCommand(msg.k, msg.v);
    else res = this.ctrl.command(msg);
    this.emit({ t: 'ack', id: msg.id ?? null, c: msg.c, ...res });
  }

  simCommand(k, v) {
    const s = this.sim;
    switch (k) {
      case 'ambientC': s.ambientC = clamp(+v, 15, 45); break;
      case 'rh': s.rh = clamp(+v, 10, 95); break;
      case 'gapMm': if ([3, 4, 5].includes(+v)) { s.gapMm = +v; this.ctrl.gap = s.gapMm / 1000; } else return { ok: false, err: 'gap 3/4/5' }; break;
      case 'filter': s.filter = clamp(+v, 0, 1); break;
      case 'imbalance': s.imbalance = clamp(+v, 0, 1); break;
      case 'loose': s.loose = !!v; break;
      case 'cooling': s.cooling = !!v; break;
      case 'stall': s.stall = !!v; break;
      case 'sensor': s.sensor = ['none', 'sht', 'ina', 'mpu', 'ntc'].includes(v) ? v : 'none'; break;
      case 'people': s.people = Array.isArray(v) ? v.slice(0, 3).map((p) => ({ x: clamp(+p.x, -1.45, 1.45), y: clamp(+p.y, -1.45, 1.45) })) : []; break;
      case 'timeScale': s.timeScale = clamp(+v, 1, 120); break;
      case 'clearInjections':
        Object.assign(s, { filter: 0.05, imbalance: 0, loose: false, cooling: false, stall: false, sensor: 'none' });
        break;
      case 'coolDown': this.plant.motorC = s.ambientC + 5; break;
      default: return { ok: false, err: 'unknown sim key' };
    }
    return { ok: true };
  }

  /* ---------------- simulation loop ---------------- */
  /** Advance by real seconds; runs fixed 100 ms control steps (x timeScale). */
  tick(realDt) {
    const dt = CONTROL.LOOP_MS / 1000;
    this._acc += Math.min(realDt, 0.5) * this.sim.timeScale;
    let n = 0;
    while (this._acc >= dt && n < 2000) { this.stepOnce(dt); this._acc -= dt; n++; }
    this._telAcc += realDt;
    if (this._telAcc >= CONTROL.TELEMETRY_MS / 1000) { this._telAcc = 0; this.emit(this.telemetry()); }
  }

  stepOnce(dt) {
    const s = this.sim, p = this.plant, a = this.actuators;
    const gap = s.gapMm / 1000;
    const K = lossFactorFromFilter(s.filter);
    this.up += dt;

    /* motor dynamics */
    const enabled = a.motorEnable;
    if (enabled && !s.stall) p.rpm += (a.rpmCmd - p.rpm) * (1 - Math.exp(-dt / 0.6));
    else if (s.stall) p.rpm *= Math.exp(-dt / 0.15);
    else p.rpm *= Math.exp(-dt / 2.5);
    if (p.rpm < 5) p.rpm = 0;

    /* electrical */
    let dcW = p.rpm > 20 ? dcPower(p.rpm, K, gap) * (1 + 0.12 * s.imbalance) : 0;
    if (s.stall && enabled && a.rpmCmd > 200) dcW = AERO.BUS_V * 3.3;  // locked rotor
    if (s.cooling && p.rpm > 20) dcW += 3;                              // friction
    p.dcW = dcW;
    const busV = AERO.BUS_V - 0.12 * (dcW / AERO.BUS_V);
    p.busA = dcW / busV;
    p.busV = busV;

    /* thermal */
    const lossW = dcW * (1 - AERO.ETA_MOTOR) + (s.cooling && p.rpm > 20 ? THERMAL.FAULT_EXTRA_W : 0);
    const rth = THERMAL.RTH_K_PER_W * (s.cooling ? THERMAL.BLOCKED_RTH_X : 1);
    p.motorC += dt * (lossW - (p.motorC - s.ambientC) / rth) / THERMAL.C_J_PER_K;
    p.roomC += (s.ambientC - p.roomC) * (1 - Math.exp(-dt / 30));

    /* vibration (RMS velocity mm/s) and tilt */
    const w2 = (p.rpm / 1500) ** 2;
    let vib = 0.35 * w2 + 5.5 * s.imbalance * w2;
    if (s.loose) vib = vib * 2.6 + (p.rpm > 50 ? 1.2 : 0);
    p.vib = vib;
    p.tilt = 0.3 + (s.loose ? 2.2 : 0);

    /* sensors (what the ESP32 reads) */
    const ok = { sht: s.sensor !== 'sht', ina: s.sensor !== 'ina', mpu: s.sensor !== 'mpu', ntc: s.sensor !== 'ntc', tach: true, radar: true };
    const sn = {
      ok,
      roomC: p.roomC + gauss() * 0.05,
      rh: s.rh + gauss() * 0.3,
      busV: busV + gauss() * 0.02,
      busA: Math.max(0, p.busA + gauss() * 0.01),
      motorC: p.motorC + gauss() * 0.1,
      vib: Math.max(0, p.vib + Math.abs(gauss()) * 0.05),
      tilt: p.tilt + gauss() * 0.03,
      rpm: Math.max(0, p.rpm + gauss() * 4),
      people: s.people.map((q) => ({ x: q.x + gauss() * 0.03, y: q.y + gauss() * 0.03 })),
    };
    if (!ok.ina) { sn.busA = NaN; sn.busV = NaN; }
    if (!ok.ntc) sn.motorC = NaN;
    if (!ok.mpu) { sn.vib = NaN; sn.tilt = NaN; }
    if (!ok.sht) { sn.roomC = NaN; sn.rh = NaN; }
    this.lastSensors = sn;

    /* controller decides */
    const shtFallback = ok.sht ? sn : { ...sn, roomC: 28, rh: 55 };
    this.actuators = this.ctrl.step(shtFallback, dt);
  }

  telemetry() {
    const c = this.ctrl, p = this.plant, s = this.sim, sn = this.lastSensors;
    const est = c.estimates(p.rpm);
    const r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
    const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
    const running = p.rpm > 20;
    return {
      t: 'tel', id: this.id, sim: true, ts: Date.now(), up: Math.round(this.up),
      status: c.status, mode: c.settings.mode, power: c.settings.power,
      speedSet: c.lastSpeedPct, steer: c.settings.steer,
      rpm: Math.round(p.rpm), rpmCmd: Math.round(c.rpmCmd),
      jet: r2(est.jet), flow: Math.round(est.flow * 10000) / 10000, gap: s.gapMm,
      busV: r2(sn?.busV), busA: r2(sn?.busA), dcW: r1(sn ? sn.busV * sn.busA : 0),
      wallW: r1(sn && Number.isFinite(sn.busA) ? wallPower(sn.busV * sn.busA, running) : null),
      motorC: r1(sn?.motorC), roomC: r1(sn?.roomC), rh: r1(sn?.rh),
      vib: r2(sn?.vib), tilt: r2(sn?.tilt),
      vanes: this.actuators.vanes.map((v) => Math.round(v)),
      vanesManual: c.settings.zonesManual,
      occ: c.occupied,
      people: s.people,
      kEst: r2(est.kEst), filterPct: est.filterPct,
      noise: r1(noiseEstimate(p.rpm, est.jet)),
      led: this.actuators.led,
      faults: [...c.faults], warns: [...c.warns],
      sensors: sn ? sn.ok : {},
      simState: { ...s, timeScale: s.timeScale },
    };
  }
}

export { STATUS };
