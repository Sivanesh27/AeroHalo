/**
 * Runs the simulated AeroHalo through every safety scenario on the deck
 * and checks the controller reacts as specified.  Run: node tests/controller-scenarios.test.mjs
 */
import { SimulatedDevice } from '../web/js/core/simulated-device.js';

let failures = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`);
  if (!cond) failures++;
};
const run = (dev, seconds) => { for (let i = 0; i < seconds * 10; i++) dev.stepOnce(0.1); return dev.telemetry(); };
const fresh = () => {
  const d = new SimulatedDevice({ onMessage: () => {} });
  d.handle({ t: 'cmd', c: 'power', on: true });
  d.handle({ t: 'cmd', c: 'speed', v: 75 });
  return d;
};

// 1. design point
{ const d = fresh(); d.sim.filter = 0; const t = run(d, 20);
  check('Design point ~1500 rpm', Math.abs(t.rpm - 1500) < 40, `${t.rpm} rpm`);
  check('Jet ~10 m/s', Math.abs(t.jet - 9.9) < 0.5, `${t.jet} m/s`);
  check('DC power ~39 W', Math.abs(t.dcW - 38) < 3, `${t.dcW} W`);
  check('Wall power <= 45 W', t.wallW <= 45, `${t.wallW} W`);
  check('Status RUNNING', t.status === 'RUNNING', t.status); }

// 2. filter loading: compensation then warning then blocked
{ const d = fresh(); d.sim.filter = 0; run(d, 15); d.sim.filter = 0.3; const t = run(d, 30);
  check('Partial clog: constant-airflow comp raises rpm', t.rpm > 1530, `${t.rpm} rpm, filter est ${t.filterPct}%`);
  check('Partial clog: FILTER_DIRTY warning', t.warns.includes('FILTER_DIRTY'), t.warns.join(','));
  d.sim.filter = 0.9; const t2 = run(d, 20);
  check('Blocked intake: INTAKE_BLOCKED + ramp down', t2.faults.includes('INTAKE_BLOCKED') && t2.status === 'REDUCED' && t2.rpm < 1100, `${t2.status} ${t2.rpm} rpm`); }

// 3. imbalance
{ const d = fresh(); run(d, 15); d.sim.imbalance = 1; const t = run(d, 3);
  check('Imbalance: VIBRATION_HIGH stop', t.faults.includes('VIBRATION_HIGH') && t.status === 'FAULT', `${t.status} vib ${t.vib}`);
  const t2 = run(d, 15); check('Imbalance: motor spun down', t2.rpm === 0, `${t2.rpm}`); }

// 4. loose mount
{ const d = fresh(); run(d, 15); d.sim.loose = true; const t = run(d, 1);
  check('Loose mount: LOOSE_MOUNT stop', t.faults.includes('LOOSE_MOUNT'), t.faults.join(',')); }

// 5. overheating: derate at 70, stop at 85
{ const d = fresh(); run(d, 15); d.sim.cooling = true;
  let derated = false, t;
  for (let i = 0; i < 3000; i++) { t = run(d, 1); if (t.status === 'DERATED') derated = true; if (t.faults.includes('MOTOR_OVERTEMP')) break; }
  check('Overheat: derated first (70 C)', derated);
  check('Overheat: stopped at 85 C', t.faults.includes('MOTOR_OVERTEMP'), `${t.motorC} C`);
  d.handle({ t: 'cmd', c: 'reset' }); check('Overheat: reset refused while hot', d.ctrl.faults.has('MOTOR_OVERTEMP')); }

// 6. sensor failure
{ const d = fresh(); run(d, 10); d.sim.sensor = 'mpu'; const t = run(d, 1);
  check('Sensor fail: SAFE_STOP amber', t.status === 'SAFE_STOP' && t.led.color === '#f59e0b', `${t.status} ${t.led.color}`); }

// 7. stall
{ const d = fresh(); run(d, 15); d.sim.stall = true; const t = run(d, 4);
  check('Stall: STALL fault', t.faults.includes('STALL'), t.faults.join(',')); }

// 8. person under zone -> avoid (throttle) / focus
{ const d = fresh(); d.sim.people = [{ x: 1.0, y: 0.05 }]; let t = run(d, 5);
  check('Person in zone 1: occupancy detected', t.occ[0] === true, JSON.stringify(t.occ));
  check('Avoid policy: zone 1 vane throttled', t.vanes[0] <= -20, `vane ${t.vanes[0]}`);
  d.handle({ t: 'cmd', c: 'steer', v: 'focus' }); t = run(d, 3);
  check('Focus policy: zone 1 vane aimed down', t.vanes[0] >= 20, `vane ${t.vanes[0]}`); }

// 9. auto mode follows temperature
{ const d = new SimulatedDevice(); d.handle({ t: 'cmd', c: 'power', on: true });
  d.sim.ambientC = 24; d.plant.roomC = 24; let t = run(d, 20); const lo = t.rpm;
  d.sim.ambientC = 31; t = run(d, 120); 
  check('Auto mode: hotter room -> faster', t.rpm > lo + 300, `${lo} -> ${t.rpm} rpm`); }

console.log(failures ? `\n${failures} FAILED` : '\nAll scenarios passed');
process.exit(failures ? 1 : 0);
