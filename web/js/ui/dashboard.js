/** Dashboard tab: telemetry, charts, zones, safety, simulation lab, event log. */
import { h, $, fmt, toast } from './dom.js';
import { LineChart } from './charts.js';
import { FanControls } from './fan-controls.js';
import { ZONE_COLORS } from './unit-model.js';
import { FAULTS, WARNINGS, CONTROL, TARGETS } from '../core/constants.js';

const STATUS_TEXT = {
  OFF: ['Off', 'The fan is switched off. Turn it on with the Power switch.'],
  STARTING: ['Starting', 'Soft-starting the motor (no sudden jolts or noise).'],
  RUNNING: ['Running normally', 'Air is circulating. All safety checks are OK.'],
  DERATED: ['Running – motor cooling down', 'The motor got warm (above 70 °C), so speed is reduced to 70 %.'],
  REDUCED: ['Running slow – intake blocked', 'Current rose above 1.3× normal: the filter or grille is blocked. Clean the filter, then press Reset.'],
  FAULT: ['Stopped for safety', 'A protection tripped and the motor was stopped. See Safety status below.'],
  SAFE_STOP: ['Safe stop – sensor lost', 'A safety sensor stopped answering, so the fan will not run blind. LED ring shows amber.'],
};

export class Dashboard {
  constructor(link) {
    this.link = link;
    this.cmd = (c, a) => link.command(c, a).catch((e) => toast(e.message, 'warn'));

    this.controls = new FanControls(link);
    $('#dashControls').append(this.controls.el);

    // tiles
    const tile = (k, unit, hint) => {
      const v = h('span.v', '–'), bar = h('div.bar', { style: { width: '0%' } }), hintEl = h('div.hint', hint || '');
      const el = h('div.tile', h('div.k', k), h('div', v, h('span.u', unit)), hintEl, bar);
      return { el, v, bar, hint: hintEl };
    };
    this.t = {
      rpm: tile('Impeller', 'rpm', 'design 1500'),
      jet: tile('Jet speed', 'm/s', 'at the slit (est.)'),
      flow: tile('Primary air', 'm³/min', 'through the slit'),
      power: tile('Power (wall)', 'W', `target ≤ ${TARGETS.POWER_MAX_W} W`),
      motor: tile('Motor temp', '°C', 'derate 70 · stop 85'),
      room: tile('Room', '°C', ''),
      vib: tile('Vibration', 'mm/s', `target ≤ ${TARGETS.VIBRATION_MAX_MMS}`),
      filter: tile('Filter loading', '%', 'from current rise'),
      noise: tile('Noise (est.)', 'dB(A)', `target ≤ ${TARGETS.NOISE_MAX_DBA}`),
      current: tile('Motor current', 'A', '24 V bus'),
    };
    $('#tiles').append(...Object.values(this.t).map((x) => x.el));

    // charts
    this.charts = [
      new LineChart({ title: 'Impeller speed', unit: 'rpm', digits: 0, series: [{ key: 'rpm', color: '#22d3ee' }, { key: 'rpmCmd', color: '#64748b', label: 'cmd' }], min: 0, max: 2000 }),
      new LineChart({ title: 'Power at the wall', unit: 'W', series: [{ key: 'wallW', color: '#facc15' }], min: 0, max: 60, lines: [{ v: 45, color: '#ef4444', label: '45 W limit' }] }),
      new LineChart({ title: 'Motor temperature', unit: '°C', series: [{ key: 'motorC', color: '#fb923c' }], min: 20, max: 95, lines: [{ v: 70, color: '#facc15', label: 'derate 70' }, { v: 85, color: '#ef4444', label: 'stop 85' }] }),
      new LineChart({ title: 'Vibration', unit: 'mm/s', digits: 2, series: [{ key: 'vib', color: '#a855f7' }], min: 0, max: 6, lines: [{ v: CONTROL.VIB_WARN, color: '#facc15', label: 'warn' }, { v: CONTROL.VIB_TRIP, color: '#ef4444', label: 'trip' }] }),
      new LineChart({ title: 'Motor current', unit: 'A', digits: 2, series: [{ key: 'busA', color: '#22c55e' }], min: 0, max: 3.5 }),
      new LineChart({ title: 'Jet speed (est.)', unit: 'm/s', series: [{ key: 'jet', color: '#3b82f6' }], min: 0, max: 14 }),
    ];
    $('#charts').append(...this.charts.map((c) => c.el));
    setInterval(() => this.charts.forEach((c) => c.draw()), 250);

    this.buildZones();
    this.buildSimLab();
    this.sensorTiles = $('#sensorTiles');
    $('#logClear').onclick = () => { $('#eventLog').innerHTML = ''; };
  }

  /* ---------------- zones ---------------- */
  buildZones() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '-120 -120 240 240'); svg.classList.add('zone-svg');
    const arc = (a0, a1, r0, r1) => {
      const p = (a, r) => `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`;
      return `M${p(a0, r1)} A${r1},${r1} 0 0 1 ${p(a1, r1)} L${p(a1, r0)} A${r0},${r0} 0 0 0 ${p(a0, r0)} Z`;
    };
    this.zoneEls = [];
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, a0 = a - Math.PI / 6 + 0.04, a1 = a + Math.PI / 6 - 0.04;
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', arc(a0, a1, 62, 92));
      path.setAttribute('fill', ZONE_COLORS[i]);
      path.addEventListener('click', () => this.selectZone(i));
      const txt = document.createElementNS(NS, 'text');
      txt.setAttribute('x', Math.cos(a) * 77); txt.setAttribute('y', Math.sin(a) * 77 + 4);
      txt.setAttribute('text-anchor', 'middle'); txt.setAttribute('font-size', '12'); txt.setAttribute('font-weight', '800'); txt.setAttribute('fill', '#04121c');
      txt.setAttribute('pointer-events', 'none');
      txt.textContent = 'Z' + (i + 1);
      const arrow = document.createElementNS(NS, 'line');
      arrow.setAttribute('stroke', ZONE_COLORS[i]); arrow.setAttribute('stroke-width', '4'); arrow.setAttribute('stroke-linecap', 'round');
      const person = document.createElementNS(NS, 'text');
      person.setAttribute('x', Math.cos(a) * 108); person.setAttribute('y', Math.sin(a) * 108 + 5);
      person.setAttribute('text-anchor', 'middle'); person.setAttribute('font-size', '15'); person.textContent = '🧍';
      person.style.display = 'none';
      svg.append(path, arrow, txt, person);
      this.zoneEls.push({ path, arrow, txt, person, a });
    }
    const hub = document.createElementNS(NS, 'circle');
    hub.setAttribute('r', '40'); hub.setAttribute('fill', '#17223d'); hub.setAttribute('stroke', '#24324f');
    const ht = document.createElementNS(NS, 'text');
    ht.setAttribute('text-anchor', 'middle'); ht.setAttribute('y', '5'); ht.setAttribute('fill', '#93a3c2'); ht.setAttribute('font-size', '11');
    ht.textContent = 'top view';
    svg.append(hub, ht);

    this.zoneSel = null;
    this.zoneSlider = h('input', { type: 'range', min: CONTROL.VANE_MIN, max: CONTROL.VANE_MAX, value: 8 });
    this.zoneSliderVal = h('b', '');
    this.zoneSlider.oninput = () => { this.zoneSliderVal.textContent = describeVane(+this.zoneSlider.value); };
    this.zoneSlider.onchange = () => this.cmd('zone', { i: this.zoneSel, a: +this.zoneSlider.value });
    this.zoneTitle = h('b', '');
    this.zoneEdit = h('div.ctrl-row.hidden', h('div.lbl', this.zoneTitle, this.zoneSliderVal), this.zoneSlider,
      h('div.row', h('button.btn', { onclick: () => this.cmd('zone', { i: this.zoneSel, a: null }) }, 'Back to automatic'),
        h('button.btn', { onclick: () => this.cmd('zonesAuto') }, 'All zones automatic')));
    this.zoneInfo = h('small.muted', '');
    $('#zoneWidget').append(svg, this.zoneEdit, this.zoneInfo);
  }

  selectZone(i) {
    this.zoneSel = i;
    this.zoneEdit.classList.remove('hidden');
    this.zoneTitle.textContent = `Zone ${i + 1} vane`;
    this.zoneTitle.style.color = ZONE_COLORS[i];
    const v = this.last?.vanes?.[i] ?? 8;
    this.zoneSlider.value = v; this.zoneSliderVal.textContent = describeVane(v);
  }

  /* ---------------- simulation lab ---------------- */
  buildSimLab() {
    const sim = (k, v) => this.cmd('sim', { k, v });
    const slider = (min, max, step, val, k, fmtFn) => {
      const out = h('b', fmtFn(val));
      const s = h('input', { type: 'range', min, max, step, value: val });
      s.oninput = () => { out.textContent = fmtFn(+s.value); s.dataset.touch = Date.now(); };
      s.onchange = () => sim(k, +s.value);
      s._out = out; s._fmt = fmtFn;
      return { s, out };
    };
    const toggle = (k) => { const i = h('input', { type: 'checkbox', onchange: (e) => sim(k, e.target.checked) }); return { i, el: h('label.toggle', i, h('span')) }; };
    const item = (title, desc, control) => h('div.inject-item', h('div.h', h('span', title), control), h('p', desc));

    this.lab = {
      ambient: slider(18, 40, 0.5, 30.5, 'ambientC', (v) => `${v} °C`),
      rh: slider(20, 95, 1, 62, 'rh', (v) => `${v} %`),
      filter: slider(0, 1, 0.05, 0.05, 'filter', (v) => `${Math.round(v * 100)} %`),
      imbalance: slider(0, 1, 0.05, 0, 'imbalance', (v) => `${Math.round(v * 100)} %`),
      loose: toggle('loose'), cooling: toggle('cooling'), stall: toggle('stall'),
      sensor: h('select', { onchange: (e) => sim('sensor', e.target.value) },
        ...[['none', 'All connected'], ['sht', 'Unplug SHT31 (temp)'], ['ina', 'Unplug INA219 (current)'], ['mpu', 'Unplug MPU6050 (vibration)'], ['ntc', 'Unplug NTC (motor temp)']].map(([v, l]) => h('option', { value: v }, l))),
      gap: null, time: null,
    };
    const L = this.lab;
    L.gap = h('div.seg', ...[3, 4, 5].map((g) => h('button', { type: 'button', onclick: () => sim('gapMm', g), 'data-v': g }, g + ' mm')));
    L.time = h('div.seg', ...[1, 10, 60].map((g) => h('button', { type: 'button', onclick: () => sim('timeScale', g), 'data-v': g }, g + '×')));

    $('#simLabBody').append(h('div.inject',
      h('div.ctrl-row', h('div.lbl', 'Room temperature', L.ambient.out), L.ambient.s),
      h('div.ctrl-row', h('div.lbl', 'Humidity', L.rh.out), L.rh.s),
      h('div.ctrl-row', h('div.lbl', 'Slit gap (shims)'), L.gap),
      h('div.ctrl-row', h('div.lbl', 'Time speed'), L.time, h('small.muted', 'Speed up time to watch slow things (motor heating) happen in seconds.')),
      h('h3', { style: { marginTop: '6px' } }, 'Inject a fault'),
      item(h('span', 'Clog the filter ', L.filter.out), 'Dust or a cloth over the intake. Watch current rise, the fan compensate, warn, then ramp down.', null),
      L.filter.s,
      item(h('span', 'Unbalance the impeller ', L.imbalance.out), 'Like a chipped blade or a stuck dust clump. Vibration rises; above 4.5 mm/s it stops.', null),
      L.imbalance.s,
      item('Loosen the ceiling mount', 'Housing tilts and rattles; it stops at once. The steel safety cable holds it.', L.loose.el),
      item('Block motor cooling', 'Overheating test: derate at 70 °C, stop at 85 °C. Use 60× time speed.', L.cooling.el),
      item('Jam the motor', 'Powered but not turning (stall). Power is cut within 2 s.', L.stall.el),
      item('Unplug a sensor', 'A safety sensor stops answering. The fan does a safe stop (amber).', L.sensor),
      h('div.row', h('button.btn', { onclick: () => sim('clearInjections') }, 'Remove all injected faults'),
        h('button.btn', { onclick: () => sim('coolDown') }, 'Cool motor now'),
        h('button.btn.warn', { onclick: () => this.cmd('reset') }, '↺ Reset faults')),
    ));
  }

  syncSimLab(st) {
    const L = this.lab;
    const set = (sl, v) => { if (!sl.s.dataset.touch || Date.now() - sl.s.dataset.touch > 1500) { sl.s.value = v; sl.out.textContent = sl.s._fmt(v); } };
    set(L.ambient, st.ambientC); set(L.rh, st.rh); set(L.filter, st.filter); set(L.imbalance, st.imbalance);
    L.loose.i.checked = st.loose; L.cooling.i.checked = st.cooling; L.stall.i.checked = st.stall;
    if (document.activeElement !== L.sensor) L.sensor.value = st.sensor;
    [...L.gap.children].forEach((b) => b.classList.toggle('on', +b.dataset.v === st.gapMm));
    [...L.time.children].forEach((b) => b.classList.toggle('on', +b.dataset.v === st.timeScale));
  }

  /* ---------------- telemetry ---------------- */
  update(t) {
    this.last = t;
    this.controls.update(t);
    // banner
    const [title, desc] = STATUS_TEXT[t.status] || [t.status, ''];
    $('#statusTitle').textContent = title;
    $('#statusDesc').textContent = desc;
    const banner = $('#statusBanner');
    banner.className = 'status-banner' + (t.status === 'FAULT' ? ' fault' : t.status === 'SAFE_STOP' ? ' safe' : (t.warns?.length || t.status === 'REDUCED' || t.status === 'DERATED') ? ' warn' : '');
    const orb = $('#ledOrb');
    const col = t.led?.color || '#000';
    orb.style.background = col; orb.style.boxShadow = col !== '#000000' ? `0 0 22px ${col}` : 'none';
    orb.className = 'led-orb ' + (t.led?.mode === 'blink' ? 'blink' : t.led?.mode === 'breathe' || t.led?.mode === 'pulse' ? 'breathe' : '');
    const src = $('#dashSrc');
    src.textContent = t.sim ? 'SIMULATION' : 'HARDWARE'; src.className = 'badge ' + (t.sim ? 'sim' : 'hw');

    // tiles
    const T = this.t;
    const set = (tl, v, d, pct, state) => { tl.v.textContent = fmt(v, d); tl.bar.style.width = Math.max(0, Math.min(100, pct)) + '%'; tl.el.className = 'tile' + (state ? ' ' + state : ''); };
    set(T.rpm, t.rpm, 0, t.rpm / 19);
    set(T.jet, t.jet, 1, t.jet / 0.14);
    set(T.flow, t.flow * 60, 2, t.flow * 60 / 0.06);
    set(T.power, t.wallW, 1, t.wallW / 0.6, t.wallW > TARGETS.POWER_MAX_W ? 'warn' : '');
    set(T.motor, t.motorC, 1, (t.motorC - 20) / 0.7, t.motorC >= 85 ? 'bad' : t.motorC >= 70 ? 'warn' : '');
    set(T.room, t.roomC, 1, (t.roomC - 15) / 0.25); T.room.hint.textContent = `RH ${fmt(t.rh, 0)} %`;
    set(T.vib, t.vib, 2, t.vib / 0.06, t.vib > CONTROL.VIB_TRIP ? 'bad' : t.vib > TARGETS.VIBRATION_MAX_MMS ? 'warn' : '');
    set(T.filter, t.filterPct, 0, t.filterPct, t.filterPct > 40 ? 'bad' : t.filterPct > 25 ? 'warn' : '');
    set(T.noise, t.noise, 1, (t.noise - 20) / 0.35, t.noise > TARGETS.NOISE_MAX_DBA ? 'warn' : '');
    set(T.current, t.busA, 2, t.busA / 0.04);

    const now = Date.now();
    for (const c of this.charts) c.push(now, t);

    // zones
    this.zoneEls.forEach((z, i) => {
      const v = t.vanes?.[i] ?? 0;
      const open = v < 0 ? Math.max(0.3, 1 - Math.abs(v) / 50) : 1;
      z.path.setAttribute('opacity', (0.35 + 0.65 * open).toFixed(2));
      z.path.setAttribute('stroke', t.vanesManual?.[i] !== null && t.vanesManual?.[i] !== undefined ? '#fff' : 'none');
      z.path.setAttribute('stroke-width', '2');
      const len = t.rpm > 50 ? 8 + Math.max(0, v) * 0.35 + 6 * open : 0;
      z.arrow.setAttribute('x1', Math.cos(z.a) * 94); z.arrow.setAttribute('y1', Math.sin(z.a) * 94);
      z.arrow.setAttribute('x2', Math.cos(z.a) * (94 + len)); z.arrow.setAttribute('y2', Math.sin(z.a) * (94 + len));
      z.person.style.display = t.occ?.[i] ? '' : 'none';
    });
    const occ = (t.occ || []).map((o, i) => (o ? 'Z' + (i + 1) : null)).filter(Boolean);
    this.zoneInfo.textContent = occ.length ? `Radar: person under ${occ.join(', ')} → ${t.steer === 'avoid' ? 'throttled (draft-free)' : t.steer === 'focus' ? 'aimed at them' : 'no change'}.` : 'Radar: nobody under the zones.';
    if (this.zoneSel !== null && document.activeElement !== this.zoneSlider) {
      this.zoneSlider.value = t.vanes?.[this.zoneSel] ?? 8;
      this.zoneSliderVal.textContent = describeVane(+this.zoneSlider.value) + (t.vanesManual?.[this.zoneSel] === null ? ' (auto)' : ' (manual)');
    }

    // safety
    const fl = $('#faultList');
    fl.innerHTML = '';
    for (const f of t.faults || []) fl.append(h('div.fault-box', h('b', '⛔ ' + (FAULTS[f]?.title || f)), FAULTS[f]?.plain || ''));
    for (const w of t.warns || []) fl.append(h('div.fault-box.warn', h('b', '⚠ ' + (WARNINGS[w]?.title || w)), WARNINGS[w]?.plain || ''));
    if (!fl.children.length) fl.append(h('div.fault-box.warn', { style: { background: 'rgba(34,197,94,.08)', borderColor: '#1d5f37' } }, h('b', '✔ All protections OK'), 'Contact, overheating, electrical, vibration and mounting checks are all clear.'));
    const S = t.sensors || {};
    this.sensorTiles.innerHTML = '';
    for (const [k, name] of [['sht', 'SHT31 temp/RH'], ['ina', 'INA219 current'], ['mpu', 'MPU6050 vibration'], ['ntc', 'NTC motor temp'], ['radar', 'LD2450 radar'], ['tach', 'Motor tacho']]) {
      const ok = S[k] !== false;
      this.sensorTiles.append(h('div.tile' + (ok ? '' : '.bad'), h('div.k', name), h('div', h('span.v', { style: { fontSize: '1rem' } }, ok ? '● OK' : '● NO DATA'))));
    }

    // sim lab
    $('#simLab').classList.toggle('hidden', !t.sim);
    if (t.sim && t.simState) this.syncSimLab(t.simState);
  }

  logEvent(e) {
    const log = $('#eventLog');
    const time = new Date(e.ts || Date.now()).toLocaleTimeString();
    log.prepend(h('div.log-item.' + (e.lvl || 'info'), h('time', time), e.msg || e.code));
    while (log.children.length > 200) log.lastChild.remove();
  }
}

export function describeVane(v) {
  v = Math.round(v);
  if (v < -2) return `${v}° · closing slit (slower, draft-free)`;
  if (v > 12) return `+${v}° · aimed down toward the room`;
  return `${v}° · along the ceiling (Coanda)`;
}
