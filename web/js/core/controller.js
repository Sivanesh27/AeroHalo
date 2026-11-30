/**
 * AeroHalo controller: speed control + zone steering + safety interlocks.
 * ---------------------------------------------------------------
 * THIS FILE IS THE REFERENCE LOGIC. firmware/aerohalo_esp32/Controller.cpp
 * is a line-by-line C++ port. If you change a rule here, change it there.
 *
 * It only sees what the real ESP32 sees: sensor readings in, actuator
 * commands out. The simulator feeds it modelled sensors; the hardware
 * feeds it SHT31 / INA219 / MPU6050 / NTC / LD2450 / tachometer readings.
 */
import { CONTROL, GEOMETRY, STATUS, LED_COLORS, AERO, FAULTS, WARNINGS } from './constants.js';
import { rpmForSpeed, nominalCurrent, estimateK, jetVelocity, clamp, filterFromLossFactor } from './physics.js';
import { zoneOfPoint, wallDistance } from './airflow-field.js';

const STOP_FAULTS = new Set(['VIBRATION_HIGH', 'LOOSE_MOUNT', 'MOTOR_OVERTEMP', 'STALL', 'OVERCURRENT']);

export class Controller {
  constructor(opts = {}) {
    this.gap = opts.gap ?? GEOMETRY.SLIT_GAP_DEFAULT;
    this.onEvent = opts.onEvent ?? (() => {});
    // user settings (persisted on the ESP32 in NVS)
    this.settings = {
      power: false,
      mode: 'auto',        // auto | manual | eco | sleep
      speed: 60,           // % for manual
      steer: 'avoid',      // avoid | focus | off   (deck: person under zone -> angle away / slow)
      zonesManual: Array(GEOMETRY.ZONES).fill(null), // null = automatic, else vane deg
    };
    this.reset(true);
  }

  reset(full = false) {
    this.status = STATUS.OFF;
    this.faults = new Set();
    this.warns = new Set();
    this.rpmCmd = 0;
    this.rpmRamp = 0;
    this.kEst = AERO.K_CLEAN;
    this.vanes = Array(GEOMETRY.ZONES).fill(CONTROL.VANE_DEFAULT);
    this.vaneTarget = this.vanes.slice();
    this.timers = { iBlock: 0, iWarn: 0, vib: 0, stall: 0, empty: 0, start: 0 };
    this.sensorFails = { sht: 0, ina: 0, mpu: 0, ntc: 0, tach: 0 };
    this.derated = false;
    this.reduced = false;
    this.identify = 0;
    if (full) this.tiltBaseline = null;
    this.lastSpeedPct = 0;
    this.lastMotorC = 25;
    this.occupied = Array(GEOMETRY.ZONES).fill(false);
    this.led = { color: LED_COLORS.OFF, mode: 'off' };
  }

  /* ---------------- commands (same JSON as the network protocol) --------------- */
  command(c) {
    const s = this.settings;
    switch (c.c) {
      case 'power':
        if (c.on && this.isLatched()) return { ok: false, err: 'Clear faults first (reset)' };
        s.power = !!c.on;
        this.event('info', s.power ? 'POWER_ON' : 'POWER_OFF', s.power ? 'Fan switched on' : 'Fan switched off');
        return { ok: true };
      case 'mode':
        if (!['auto', 'manual', 'eco', 'sleep'].includes(c.v)) return { ok: false, err: 'bad mode' };
        s.mode = c.v; this.event('info', 'MODE', `Mode: ${c.v}`); return { ok: true };
      case 'speed':
        s.speed = clamp(Math.round(+c.v || 0), 0, 100);
        if (s.mode !== 'manual') s.mode = 'manual';
        return { ok: true };
      case 'steer':
        if (!['avoid', 'focus', 'off'].includes(c.v)) return { ok: false, err: 'bad steer' };
        s.steer = c.v; this.event('info', 'STEER', `Zone steering: ${c.v}`); return { ok: true };
      case 'zone': {
        const i = c.i | 0;
        if (i < 0 || i >= GEOMETRY.ZONES) return { ok: false, err: 'bad zone' };
        s.zonesManual[i] = c.a === null || c.a === undefined ? null : clamp(+c.a, CONTROL.VANE_MIN, CONTROL.VANE_MAX);
        return { ok: true };
      }
      case 'zonesAuto':
        s.zonesManual = Array(GEOMETRY.ZONES).fill(null); return { ok: true };
      case 'reset': {
        if (this.faults.has('MOTOR_OVERTEMP') && this.lastMotorC > CONTROL.T_RESET_C)
          return { ok: false, err: `Motor still hot (${this.lastMotorC.toFixed(0)} C). Wait until below ${CONTROL.T_RESET_C} C.` };
        const had = [...this.faults];
        this.faults.clear(); this.warns.clear();
        this.timers = { iBlock: 0, iWarn: 0, vib: 0, stall: 0, empty: 0, start: 0 };
        for (const k in this.sensorFails) this.sensorFails[k] = 0;
        this.reduced = false; this.derated = false;
        this.status = s.power ? STATUS.STARTING : STATUS.OFF;
        this.event('info', 'RESET', had.length ? `Faults cleared: ${had.join(', ')}` : 'Reset');
        return { ok: true };
      }
      case 'calibrate':
        this.tiltBaseline = null; this.event('info', 'CALIBRATE', 'Mount tilt baseline re-captured'); return { ok: true };
      case 'identify':
        this.identify = 3; return { ok: true };
      default:
        return { ok: false, err: 'unsupported' };
    }
  }

  isLatched() {
    for (const f of this.faults) if (STOP_FAULTS.has(f) || f === 'SENSOR_FAIL') return true;
    return false;
  }

  event(lvl, code, msg) { this.onEvent({ t: 'evt', lvl, code, msg }); }

  raise(code) {
    if (this.faults.has(code)) return;
    this.faults.add(code);
    this.event('fault', code, `${FAULTS[code].title}: ${FAULTS[code].plain}`);
  }
  warn(code, on) {
    if (on && !this.warns.has(code)) { this.warns.add(code); this.event('warn', code, WARNINGS[code].title); }
    if (!on && this.warns.has(code)) this.warns.delete(code);
  }

  /** Requested speed % from mode + environment. */
  speedRequest(sn) {
    const s = this.settings;
    if (s.mode === 'manual') return s.speed;
    if (s.mode === 'sleep') return CONTROL.SLEEP_PCT;
    // auto + eco use the comfort curve
    const curve = CONTROL.AUTO_CURVE;
    let pct = curve[0][1];
    const t = sn.roomC;
    for (let i = 0; i < curve.length - 1; i++) {
      const [t0, p0] = curve[i], [t1, p1] = curve[i + 1];
      if (t >= t0 && t <= t1) pct = p0 + (p1 - p0) * (t - t0) / (t1 - t0);
      else if (t > t1) pct = p1;
    }
    pct += Math.max(0, sn.rh - 60) * CONTROL.AUTO_RH_BOOST_PER_PCT;
    if (s.mode === 'eco' || this.warns.has('NO_OCCUPANT')) pct = Math.min(pct, CONTROL.ECO_MAX_PCT);
    return clamp(Math.round(pct), 0, 100);
  }

  /**
   * One 100 ms control step.
   * @param {object} sn sensor snapshot { ok:{sht,ina,mpu,ntc,tach,radar}, roomC, rh, busV, busA, motorC, vib, tilt, rpm, people }
   * @param {number} dt seconds
   */
  step(sn, dt) {
    const s = this.settings;
    const T = this.timers;
    this.lastMotorC = sn.motorC;

    /* ---- 1. sensor health (deck: sensor read fails -> safe stop, amber) ---- */
    for (const k of ['sht', 'ina', 'mpu', 'ntc']) {
      this.sensorFails[k] = sn.ok[k] ? 0 : this.sensorFails[k] + 1;
      if (this.sensorFails[k] >= CONTROL.SENSOR_FAIL_COUNT && !this.faults.has('SENSOR_FAIL')) {
        this.raise('SENSOR_FAIL');
        this.event('fault', 'SENSOR_' + k.toUpperCase(), `Sensor not responding: ${k.toUpperCase()}`);
      }
    }
    const running = this.rpmRamp > 0 && s.power;

    /* ---- 2. mount tilt baseline ---- */
    if (sn.ok.mpu && this.tiltBaseline === null) this.tiltBaseline = sn.tilt;

    /* ---- 3. motor temperature (70 C derate / 85 C stop) ---- */
    if (sn.ok.ntc) {
      if (sn.motorC >= CONTROL.T_STOP_C) this.raise('MOTOR_OVERTEMP');
      if (!this.derated && sn.motorC >= CONTROL.T_DERATE_C) { this.derated = true; this.warn('MOTOR_HOT', true); }
      if (this.derated && sn.motorC <= CONTROL.T_DERATE_RELEASE_C) { this.derated = false; this.warn('MOTOR_HOT', false); }
    }

    /* ---- 4. vibration + loose mount ---- */
    if (sn.ok.mpu) {
      this.warn('VIBRATION_ELEVATED', running && sn.vib > CONTROL.VIB_WARN);
      T.vib = sn.vib > CONTROL.VIB_TRIP ? T.vib + dt : 0;
      const tiltDelta = this.tiltBaseline === null ? 0 : Math.abs(sn.tilt - this.tiltBaseline);
      if (sn.vib > CONTROL.VIB_LOOSE || tiltDelta > CONTROL.TILT_LOOSE_DEG) this.raise('LOOSE_MOUNT');
      else if (T.vib >= CONTROL.VIB_TRIP_HOLD_S) this.raise('VIBRATION_HIGH');
    }

    /* ---- 5. electrical: over-current, stall, blocked intake ---- */
    const baseRpm = rpmForSpeed(this.lastSpeedPct);
    if (sn.ok.ina) {
      if (sn.busA > CONTROL.I_HARD_LIMIT_A) this.raise('OVERCURRENT');
      // loss-factor estimate from measured power at the measured speed
      if (running && sn.rpm > 400 && this.status !== STATUS.STARTING) {
        const k = estimateK(sn.rpm, sn.busV * sn.busA, this.gap);
        this.kEst += CONTROL.K_EST_ALPHA * (clamp(k, 2, 20) - this.kEst);
      }
      const iNom = baseRpm > 0 ? nominalCurrent(baseRpm, this.gap) : 0;
      const ratio = iNom > 0.05 ? sn.busA / iNom : 0;
      const steady = running && sn.rpm > 400 && this.status !== STATUS.STARTING && Math.abs(this.rpmRamp - this.rpmCmd) < 30;
      const blocked = ratio > CONTROL.I_BLOCK_RATIO || this.kEst > CONTROL.I_BLOCK_K;
      T.iBlock = steady && blocked ? T.iBlock + dt : 0;
      T.iWarn = steady && ratio > CONTROL.I_FILTER_WARN_RATIO ? T.iWarn + dt : Math.max(0, T.iWarn - dt);
      if (T.iBlock >= CONTROL.I_BLOCK_HOLD_S && !this.faults.has('INTAKE_BLOCKED')) {
        this.raise('INTAKE_BLOCKED'); this.reduced = true;
      }
      if (T.iWarn >= CONTROL.I_FILTER_WARN_HOLD_S) this.warn('FILTER_DIRTY', true);
    }
    if (sn.ok.tach) {
      T.stall = running && this.rpmRamp > 400 && sn.rpm < CONTROL.STALL_RPM ? T.stall + dt : 0;
      if (T.stall >= CONTROL.STALL_HOLD_S) this.raise('STALL');
    }

    /* ---- 6. occupancy ---- */
    const people = sn.ok.radar ? sn.people : [];
    T.empty = people.length === 0 ? T.empty + dt : 0;
    this.warn('NO_OCCUPANT', s.power && (s.mode === 'auto') && T.empty >= CONTROL.EMPTY_ROOM_ECO_S);

    /* ---- 7. state machine ---- */
    const latched = this.isLatched();
    let pct = this.speedRequest(sn);
    this.lastSpeedPct = pct;
    let target = 0;
    if (!s.power || pct <= 0) {
      this.status = STATUS.OFF;
    } else if (this.faults.has('SENSOR_FAIL')) {
      this.status = STATUS.SAFE_STOP;
    } else if (latched) {
      this.status = STATUS.FAULT;
    } else {
      target = rpmForSpeed(pct);
      // constant-airflow compensation (holds jet speed as the filter loads)
      if (!this.reduced) {
        const comp = clamp(Math.sqrt(this.kEst / AERO.K_CLEAN), 1, CONTROL.COMP_MAX);
        target *= comp;
      } else {
        target = rpmForSpeed(pct * CONTROL.I_BLOCK_FALLBACK);
      }
      if (this.derated) target *= CONTROL.DERATE_FACTOR;
      target = Math.min(CONTROL.RPM_MAX, target);
      if (this.rpmRamp < 200 && this.status !== STATUS.STARTING) { this.status = STATUS.STARTING; T.start = 0; }
      if (this.status === STATUS.STARTING) {
        T.start += dt;
        if (Math.abs(this.rpmRamp - target) < 40 || T.start > 12) this.status = STATUS.RUNNING;
      } else {
        this.status = this.reduced ? STATUS.REDUCED : this.derated ? STATUS.DERATED : STATUS.RUNNING;
      }
    }
    this.rpmCmd = target;
    // soft start / soft stop ramp
    const maxStep = CONTROL.RPM_RAMP_PER_S * dt * (target === 0 && latched ? 3 : 1);
    this.rpmRamp += clamp(target - this.rpmRamp, -maxStep, maxStep);
    if (target === 0 && this.rpmRamp < 120) this.rpmRamp = 0;

    /* ---- 8. zone vanes ---- */
    const occ = Array(GEOMETRY.ZONES).fill(false);
    for (const p of people) {
      const r = Math.hypot(p.x, p.y);
      if (r < 0.35 || r > wallDistance(Math.atan2(p.y, p.x)) + 0.1) continue;
      occ[zoneOfPoint(p.x, p.y)] = true;
    }
    this.occupied = occ;
    for (let i = 0; i < GEOMETRY.ZONES; i++) {
      let a = CONTROL.VANE_DEFAULT;
      if (s.zonesManual[i] !== null) a = s.zonesManual[i];
      else if (occ[i] && s.steer === 'avoid') a = CONTROL.VANE_AVOID;
      else if (occ[i] && s.steer === 'focus') a = CONTROL.VANE_FOCUS;
      else if (s.mode === 'sleep') a = 0;
      this.vaneTarget[i] = a;
      const d = CONTROL.VANE_RATE_DEG_S * dt;
      this.vanes[i] += clamp(a - this.vanes[i], -d, d);
    }

    /* ---- 9. LED ring ---- */
    if (this.identify > 0) this.identify -= dt;
    const led = this.identify > 0 ? { color: LED_COLORS.IDENTIFY, mode: 'rainbow' }
      : { color: LED_COLORS[this.status] ?? '#000', mode: ledMode(this.status) };
    if (s.mode === 'sleep' && this.status === STATUS.RUNNING) led.mode = 'dim';
    this.led = led;

    return {
      motorEnable: this.rpmRamp > 0 && !latched && !this.faults.has('SENSOR_FAIL'),
      rpmCmd: this.rpmRamp,
      vanes: this.vanes.slice(),
      led,
    };
  }

  /** Estimated quantities the ESP32 reports (it cannot measure the jet directly). */
  estimates(rpm) {
    const V = jetVelocity(rpm, this.kEst);
    return {
      jet: V,
      flow: V * this.gap * GEOMETRY.SLIT_OPEN_LENGTH,
      kEst: this.kEst,
      filterPct: Math.round(100 * clamp(filterFromLossFactor(this.kEst), 0, 1)),
    };
  }
}

function ledMode(status) {
  switch (status) {
    case STATUS.STARTING: return 'breathe';
    case STATUS.FAULT: return 'blink';
    case STATUS.SAFE_STOP: return 'solid';
    case STATUS.OFF: return 'off';
    case STATUS.REDUCED: return 'pulse';
    default: return 'solid';
  }
}
