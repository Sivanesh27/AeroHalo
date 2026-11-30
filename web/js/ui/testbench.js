/**
 * Test bench: enter real measurements (25-point anemometer grid for both fans
 * and the other instruments) and compute pass/fail vs the deck targets.
 * Saved in the browser; export CSV / JSON for the test report.
 */
import { h, $, seg, fmt, storage, store, download, toast } from './dom.js';
import { TARGETS } from '../core/constants.js';
import { summarize, aeroHaloField, referenceFanField, zonesFromVanes, gridMetrics } from '../core/airflow-field.js';
import { jetVelocity, rpmForSpeed, dcPower, wallPower } from '../core/physics.js';

const HEIGHTS = ['0.1', '0.6', '1.1'];
const blank = () => ({ ah: Array(25).fill(''), ref: Array(25).fill('') });
const OTHER = [
  ['ahPower', 'AeroHalo input power (W, wattmeter)', TARGETS.POWER_MAX_W, '≤'],
  ['refPower', 'Reference fan input power (W)', null],
  ['ahNoise', 'AeroHalo noise at 1 m (dB(A))', TARGETS.NOISE_MAX_DBA, '≤'],
  ['refNoise', 'Reference fan noise (dB(A))', null],
  ['ahVib', 'AeroHalo housing vibration (mm/s RMS)', TARGETS.VIBRATION_MAX_MMS, '≤'],
  ['ahTouchC', 'Hottest touchable surface after 2 h (°C)', TARGETS.TOUCH_TEMP_MAX_C, '≤'],
  ['ahMass', 'Mass (kg)', TARGETS.MASS_MAX_KG, '≤'],
  ['ahDepth', 'Depth below ceiling (mm)', TARGETS.DEPTH_MAX_MM, '≤'],
];
const CHECKS = [['finger', 'Test finger cannot touch moving parts'], ['pull', '5× weight pull test on mount'], ['faults', 'All fault-injection trips worked']];

export class TestBench {
  constructor(link) {
    this.link = link;
    this.d = storage('testbench', { height: '1.1', sets: Object.fromEntries(HEIGHTS.map((k) => [k, blank()])), other: {}, checks: {}, notes: '' });
    this.liveBuf = [];
    link.on('tel', (t) => { this.liveBuf.push(t); if (this.liveBuf.length > 60) this.liveBuf.shift(); });

    $('#tbToolbar').append(
      h('span.muted', 'Height:'), this.hSeg = seg(HEIGHTS.map((x) => [x, x + ' m']), this.d.height, (v) => { this.d.height = v; this.hSeg.set(v); this.save(); this.build(); }),
      h('button.btn', { onclick: () => this.fillSim() }, '🧪 Fill with simulated values'),
      h('button.btn', { onclick: () => this.captureLive() }, '📡 Capture live power & vibration'),
      h('button.btn', { onclick: () => this.exportCsv() }, '⬇ CSV'),
      h('button.btn', { onclick: () => download('aerohalo-test-data.json', JSON.stringify(this.d, null, 2), 'application/json') }, '⬇ JSON'),
      h('label.btn', 'Import JSON', h('input', { type: 'file', accept: '.json', style: { display: 'none' }, onchange: (e) => this.importJson(e) })),
      h('button.btn', { onclick: () => { $('#view-testbench').classList.add('print-me'); window.print(); $('#view-testbench').classList.remove('print-me'); } }, '🖨 Print report'),
      h('button.btn.danger', { onclick: () => { if (confirm('Clear all test data?')) { this.d.sets = Object.fromEntries(HEIGHTS.map((k) => [k, blank()])); this.d.other = {}; this.d.checks = {}; this.save(); this.build(); } } }, 'Clear'),
    );
    this.build();
  }

  save() { store('testbench', this.d); }

  build() {
    const set = this.d.sets[this.d.height];
    const grid = (key, title) => {
      const inputs = set[key].map((v, i) => {
        const inp = h('input', { type: 'text', inputMode: 'decimal', value: v, placeholder: '–', title: `point ${i + 1}` });
        inp.oninput = () => { set[key][i] = inp.value.trim(); this.save(); this.results(); this.mark(inp); };
        this.mark(inp);
        return inp;
      });
      return h('div.card', h('h3', title), h('div.sub', `Air speed (m/s) at ${this.d.height} m. Rows = room depth, columns = width; the unit is above the centre cell.`), h('div.tb-grid', ...inputs));
    };
    $('#tbGrids').replaceChildren(grid('ah', 'AeroHalo'), grid('ref', 'Reference 1200 mm BLDC fan'));
    const other = h('div.kv');
    for (const [k, label] of OTHER) {
      const inp = h('input', { type: 'text', inputMode: 'decimal', value: this.d.other[k] ?? '' });
      inp.oninput = () => { this.d.other[k] = inp.value.trim(); this.save(); this.results(); };
      other.append(h('span', label), inp);
    }
    const checks = h('div', { style: { marginTop: '10px', display: 'grid', gap: '6px' } }, ...CHECKS.map(([k, label]) => {
      const sel = h('select', ...[['', 'not tested'], ['pass', 'PASS'], ['fail', 'FAIL']].map(([v, l]) => h('option', { value: v, selected: (this.d.checks[k] || '') === v }, l)));
      sel.onchange = () => { this.d.checks[k] = sel.value; this.save(); this.results(); };
      return h('div.kv', h('span', label), sel);
    }));
    const notes = h('textarea', { rows: 3, placeholder: 'Notes: date, room, fan speed setting, instruments…', value: this.d.notes || '' });
    notes.oninput = () => { this.d.notes = notes.value; this.save(); };
    $('#tbOther').replaceChildren(other, checks, h('div', { style: { marginTop: '10px' } }, notes));
    this.results();
  }

  mark(inp) {
    const v = parseFloat(inp.value);
    inp.className = Number.isFinite(v) ? (v >= 0.2 ? 'ok' : 'lo') : '';
  }

  stats(key) {
    const vals = this.d.sets[this.d.height][key].map(parseFloat).filter(Number.isFinite);
    return vals.length ? { ...summarize(vals), n: vals.length } : null;
  }

  results() {
    const a = this.stats('ah'), r = this.stats('ref');
    const o = this.d.other;
    const num = (k) => (o[k] === undefined || o[k] === '' ? NaN : parseFloat(o[k]));
    const verdict = (ok) => (ok === null ? h('span.na', '–') : ok ? h('span.pass', 'PASS') : h('span.fail', 'FAIL'));
    const at11 = this.d.height === '1.1';
    const rows = [];
    rows.push(['Points entered', a ? `${a.n}/25` : '0/25', r ? `${r.n}/25` : '0/25', '25', verdict(a ? a.n === 25 : null)]);
    rows.push(['Mean air speed (m/s)', a ? fmt(a.mean, 2) : '–', r ? fmt(r.mean, 2) : '–', '≥ 0.30 at 1.1 m', verdict(a && at11 ? a.mean >= TARGETS.MEAN_SPEED_MIN : null)]);
    rows.push(['Points ≥ 0.2 m/s', a ? Math.round(a.fractionAbove02 * 100) + ' %' : '–', r ? Math.round(r.fractionAbove02 * 100) + ' %' : '–', '≥ 80 % at 1.1 m', verdict(a && at11 ? a.fractionAbove02 >= TARGETS.FRACTION_ABOVE_0_2 : null)]);
    rows.push(['Uniformity CV', a ? fmt(a.cv, 2) : '–', r ? fmt(r.cv, 2) : '–', '≤ 0.6', verdict(a ? a.cv <= TARGETS.CV_MAX : null)]);
    for (const [k, label, target, op] of OTHER) {
      if (!target) continue;
      const v = num(k);
      const refK = k.replace('ah', 'ref');
      rows.push([label.replace(/^AeroHalo /, ''), Number.isFinite(v) ? v : '–', o[refK] ?? '–', `${op} ${target}`, verdict(Number.isFinite(v) ? v <= target : null)]);
    }
    for (const [k, label] of CHECKS) rows.push([label, this.d.checks[k] || '–', '', 'pass', verdict(this.d.checks[k] ? this.d.checks[k] === 'pass' : null)]);
    $('#tbResults').replaceChildren(
      h('tr', h('th', 'Metric'), h('th', 'AeroHalo'), h('th', 'Reference'), h('th', 'Target'), h('th', '')),
      ...rows.map((x) => h('tr', h('td', x[0]), h('td.num', x[1]), h('td.num', x[2]), h('td', x[3]), h('td', x[4]))),
    );
    const passes = rows.filter((x) => x[4].className === 'pass').length;
    const fails = rows.filter((x) => x[4].className === 'fail').length;
    $('#tbVerdict').innerHTML = `<b>${passes} pass · ${fails} fail · ${rows.length - passes - fails} not tested.</b> ` +
      (a && r ? `At ${this.d.height} m AeroHalo averages ${fmt(a.mean, 2)} m/s (CV ${fmt(a.cv, 2)}) vs ${fmt(r.mean, 2)} m/s (CV ${fmt(r.cv, 2)}) for the reference fan.` : 'Enter both grids to compare the fans.');
  }

  fillSim() {
    const z = parseFloat(this.d.height);
    const rpm = rpmForSpeed(75), V = jetVelocity(rpm);
    const fa = aeroHaloField({ zones: zonesFromVanes(V, Array(6).fill(8)), gap: 0.004, on: true });
    const fr = referenceFanField(5);
    const noisy = (v) => (v * (1 + (Math.random() - 0.5) * 0.12)).toFixed(2);
    const set = this.d.sets[this.d.height];
    set.ah = gridMetrics(fa, z).values.map(noisy);
    set.ref = gridMetrics(fr, z).values.map(noisy);
    Object.assign(this.d.other, { ahPower: wallPower(dcPower(rpm)).toFixed(1), refPower: '32', ahNoise: '39', refNoise: '45', ahVib: '0.6', ahTouchC: '41', ahMass: '4.8', ahDepth: '143' });
    this.save(); this.build();
    toast('Filled with SIMULATED values (replace with real measurements)', 'warn');
  }

  captureLive() {
    const buf = this.liveBuf.filter((t) => t.rpm > 50);
    if (!buf.length) return toast('No running device data yet', 'warn');
    const avg = (k) => buf.reduce((s, t) => s + (t[k] || 0), 0) / buf.length;
    this.d.other.ahPower = avg('wallW').toFixed(1);
    this.d.other.ahVib = avg('vib').toFixed(2);
    this.save(); this.build();
    toast(`Captured ${buf.length} samples from ${buf[0].sim ? 'simulation' : 'hardware'}`);
  }

  exportCsv() {
    const lines = ['height_m,fan,point,row,col,speed_ms'];
    for (const ht of HEIGHTS) for (const fan of ['ah', 'ref']) this.d.sets[ht][fan].forEach((v, i) => lines.push(`${ht},${fan === 'ah' ? 'AeroHalo' : 'Reference'},${i + 1},${Math.floor(i / 5) + 1},${(i % 5) + 1},${v}`));
    lines.push('', 'metric,value');
    for (const [k, label] of OTHER) lines.push(`"${label}",${this.d.other[k] ?? ''}`);
    for (const [k, label] of CHECKS) lines.push(`"${label}",${this.d.checks[k] ?? ''}`);
    download('aerohalo-test-data.csv', lines.join('\n'), 'text/csv');
  }

  importJson(e) {
    const f = e.target.files[0]; if (!f) return;
    f.text().then((txt) => {
      try { const d = JSON.parse(txt); if (!d.sets) throw new Error('not an AeroHalo test file'); this.d = d; this.save(); this.hSeg.set(d.height); this.build(); toast('Test data imported'); } catch (err) { toast(err.message, 'fault'); }
    });
  }
}
