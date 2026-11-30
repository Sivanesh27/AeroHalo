/** Compare tab: AeroHalo vs conventional fan on the deck's 25-point test grid. */
import { h, $, seg, fmt } from './dom.js';
import { TARGETS, REFERENCE_FAN } from '../core/constants.js';
import { rpmForSpeed, jetVelocity, dcPower, wallPower, primaryFlow, powerForVelocity, noiseEstimate, referenceFan } from '../core/physics.js';
import { aeroHaloField, referenceFanField, zonesFromVanes, gridMetrics, samplePlane, estimatedDelivery } from '../core/airflow-field.js';
import { drawHeatmap } from './colormap.js';

export class Compare {
  constructor(link) {
    this.link = link;
    this.s = { speed: 75, gap: 4, ref: 5, z: 1.1, live: false };
    const S = this.s;
    const speedOut = h('b', S.speed + ' %');
    const speed = h('input', { type: 'range', min: 10, max: 100, value: S.speed, style: { width: '160px' } });
    speed.oninput = () => { S.speed = +speed.value; speedOut.textContent = S.speed + ' %'; this.render(); };
    this.liveBox = h('input', { type: 'checkbox', onchange: (e) => { S.live = e.target.checked; this.render(); } });
    $('#cmpControls').append(
      h('label.field', h('span', 'AeroHalo speed ', speedOut), speed),
      h('label.field', 'Slit gap', this.gapSeg = seg([[3, '3 mm'], [4, '4 mm'], [5, '5 mm']], S.gap, (v) => { S.gap = +v; this.gapSeg.set(v); this.render(); })),
      h('label.field', 'Normal fan speed step', this.refSeg = seg([1, 2, 3, 4, 5].map((v) => [v, String(v)]), S.ref, (v) => { S.ref = +v; this.refSeg.set(v); this.render(); })),
      h('label.field', 'Measure height', this.zSeg = seg([[0.1, '0.1 m'], [0.6, '0.6 m'], [1.1, '1.1 m']], S.z, (v) => { S.z = +v; this.zSeg.set(v); this.render(); })),
      h('label.row', { style: { gap: '8px' } }, h('span.toggle', this.liveBox, h('span')), h('span.muted', 'Use live device (speed, vanes, filter)')),
    );
    this.lastLive = 0;
  }

  updateLive(t) {
    this.tel = t;
    if (this.s.live && Date.now() - this.lastLive > 1500 && this.visible) { this.lastLive = Date.now(); this.render(); }
    else if (this.visible && Date.now() - this.lastLive > 3000) { this.lastLive = Date.now(); this.drawPowerChart(); }
  }

  aeroHalo() {
    const S = this.s, t = this.tel;
    if (S.live && t) {
      const zones = zonesFromVanes(t.jet || 0, t.vanes || Array(6).fill(8));
      return {
        field: aeroHaloField({ zones, gap: (t.gap || 4) / 1000, on: t.rpm > 50 }),
        wallW: t.wallW || 0, flow: t.flow || 0, gap: (t.gap || 4) / 1000, rpm: t.rpm, jet: t.jet, noise: t.noise,
        label: `live · ${t.rpm} rpm`,
      };
    }
    const gap = S.gap / 1000;
    const rpm = rpmForSpeed(S.speed);
    const V = jetVelocity(rpm);
    const zones = zonesFromVanes(V, Array(6).fill(8));
    return {
      field: aeroHaloField({ zones, gap, on: true }),
      wallW: wallPower(dcPower(rpm, 3, gap)), flow: primaryFlow(rpm, 3, gap), gap, rpm, jet: V,
      noise: noiseEstimate(rpm, V), label: `${Math.round(rpm)} rpm · ${S.gap} mm`,
    };
  }

  render() {
    if (!this.visible) return;
    const S = this.s;
    const ah = this.aeroHalo();
    const ref = referenceFanField(S.ref);
    const refP = referenceFan(S.ref, REFERENCE_FAN.STEPS);
    const mA = gridMetrics(ah.field, S.z), mR = gridMetrics(ref, S.z);
    const n = 48;
    drawHeatmap($('#heatAh'), samplePlane(ah.field, S.z, n), n, { grid: mA.values, zones: true, people: S.live ? this.tel?.people || [] : [] });
    drawHeatmap($('#heatRef'), samplePlane(ref, S.z, n), n, { grid: mR.values });
    $('#cmpAhLbl').textContent = `(${ah.label}, at ${S.z} m)`;
    $('#cmpRefLbl').textContent = `(step ${S.ref}, ${refP.w.toFixed(0)} W, at ${S.z} m)`;

    const del = estimatedDelivery(ah.flow, ah.gap);
    const svA = ah.wallW > 0 ? del.delivery / ah.wallW : 0;
    const svR = refP.q / refP.w;
    const noiseR = 30 + 3 * S.ref;
    const ok = (c) => (c ? h('span.pass', 'PASS') : h('span.fail', 'FAIL'));
    const rows = [
      ['Mean air speed (m/s)', fmt(mA.mean, 2), fmt(mR.mean, 2), `≥ ${TARGETS.MEAN_SPEED_MIN}`, S.z === 1.1 ? ok(mA.mean >= TARGETS.MEAN_SPEED_MIN) : h('span.na', 'at 1.1 m')],
      ['Points ≥ 0.2 m/s', pct(mA.fractionAbove02), pct(mR.fractionAbove02), '≥ 80 %', S.z === 1.1 ? ok(mA.fractionAbove02 >= TARGETS.FRACTION_ABOVE_0_2) : h('span.na', 'at 1.1 m')],
      ['Uniformity (CV, lower = more even)', fmt(mA.cv, 2), fmt(mR.cv, 2), `≤ ${TARGETS.CV_MAX}`, ok(mA.cv <= TARGETS.CV_MAX)],
      ['Strongest point (m/s)', fmt(mA.max, 2), fmt(mR.max, 2), '–', h('span.na', '')],
      ['Points with draft > 0.8 m/s', pct(mA.fractionDraft), pct(mR.fractionDraft), 'low', h('span.na', '')],
      ['Cooling effect (°C, approx.)', fmt(mA.coolingEffectC, 1), fmt(mR.coolingEffectC, 1), '–', h('span.na', '')],
      ['Input power (W)', fmt(ah.wallW, 1), fmt(refP.w, 0), `≤ ${TARGETS.POWER_MAX_W}`, ok(ah.wallW <= TARGETS.POWER_MAX_W)],
      ['Air delivery (m³/min)', `${fmt(del.delivery, 0)}*`, fmt(refP.q, 0), '–', h('span.na', '* est.')],
      ['Service value (m³/min per W)', `${fmt(svA, 2)}*`, fmt(svR, 1), 'report', h('span.na', 'measure')],
      ['Noise at 1 m (dB(A), est.)', fmt(ah.noise, 0), fmt(noiseR, 0), `≤ ${TARGETS.NOISE_MAX_DBA}`, ok(ah.noise <= TARGETS.NOISE_MAX_DBA)],
    ];
    $('#cmpTable').replaceChildren(
      h('tr', h('th', 'Metric'), h('th', 'AeroHalo'), h('th', 'Normal fan'), h('th', 'Target'), h('th', '')),
      ...rows.map((r) => h('tr', h('td', r[0]), h('td.num', r[1]), h('td.num', r[2]), h('td', r[3]), h('td', r[4]))),
      h('tr', h('td', { colSpan: 5, className: 'muted', style: { fontSize: '.78rem' } },
        `* Entrained delivery estimated from the wall-jet model (≈${del.ratio.toFixed(1)}× slit flow); the deck headline figures assume no entrainment. All values are pre-build estimates.`)),
    );

    const q = [
      ['Moving parts reachable', 'Yes, blades', 'No: 9.4 mm grille, 4 mm slit, shrouded impeller'],
      ['Cleaning', 'Wipe each blade, ladder needed', 'Wipe smooth shell; swap/wash filter'],
      ['Air pattern', 'Downward column, strong under fan', 'Ceiling jet, whole-room circulation, 6 zones'],
      ['Draft control', 'None', 'Zone above a person throttled or aimed'],
      ['Fault protection', 'Thermal fuse only', 'Current, vibration, mount, temperature, stall, sensor-loss trips'],
      ['Wobble / loose mount', 'Not detected', 'Vibration + tilt monitoring, safety cable'],
      ['Smart control', 'Remote at best', 'Auto by temperature/humidity, occupancy, app from anywhere'],
      ['Cost', 'Rs 3,000–5,000', 'Rs ~20,000 prototype (lower when moulded)'],
    ];
    $('#cmpQual').replaceChildren(h('tr', h('th', 'Criterion'), h('th', 'Normal fan'), h('th', 'AeroHalo')),
      ...q.map(([a, b, c]) => h('tr', h('td', a), h('td', b), h('td', c))));
    const better = mA.cv < mR.cv;
    $('#cmpVerdict').innerHTML = `<b>Reading the result:</b> the normal fan gives a higher peak (${fmt(mR.max, 2)} m/s right under it) but ${better ? 'much less even' : 'similar'} air (CV ${fmt(mR.cv, 2)} vs ${fmt(mA.cv, 2)}). AeroHalo gives ${pct(mA.fractionAbove02)} of the room at least the 0.2 m/s comfort breeze, with ${mA.fractionDraft > 0 ? 'some' : 'no'} draft spots, using about ${fmt(ah.wallW, 0)} W. Its weak point is air per watt; its strengths are safety, cleanability, evenness and control. ${mA.mean < TARGETS.MEAN_SPEED_MIN && S.z === 1.1 ? 'At this setting the mean is below the 0.30 m/s target, the open risk listed on the Assumptions slide; raise the speed or use the 5 mm shim and confirm with measurements.' : ''}`;
    this.drawPowerChart();
  }

  drawPowerChart() {
    const c = $('#powerChart');
    const g = c.getContext('2d');
    const W = c.width, H = c.height, P = { l: 50, r: 16, t: 14, b: 40 };
    g.clearRect(0, 0, W, H);
    const X = (v) => P.l + (W - P.l - P.r) * (v - 4) / 12;
    const Y = (p) => P.t + (H - P.t - P.b) * (1 - p / 100);
    g.font = '12px Inter, sans-serif'; g.strokeStyle = '#24324f'; g.fillStyle = '#93a3c2';
    for (let v = 4; v <= 16; v += 2) { g.beginPath(); g.moveTo(X(v), P.t); g.lineTo(X(v), H - P.b); g.stroke(); g.fillText(v, X(v) - 6, H - P.b + 16); }
    for (let p = 0; p <= 100; p += 20) { g.beginPath(); g.moveTo(P.l, Y(p)); g.lineTo(W - P.r, Y(p)); g.stroke(); g.fillText(p, P.l - 28, Y(p) + 4); }
    g.fillText('Slit exit velocity (m/s)', W / 2 - 70, H - 6);
    g.save(); g.translate(14, H / 2 + 40); g.rotate(-Math.PI / 2); g.fillText('Electrical power (W)', 0, 0); g.restore();
    g.fillStyle = 'rgba(34,197,94,.18)'; g.fillRect(P.l, Y(35), W - P.l - P.r, Y(28) - Y(35));
    g.fillStyle = '#4ade80'; g.fillText('BLDC fan 28–35 W', P.l + 6, Y(28) - 4);
    g.strokeStyle = '#ef4444'; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(P.l, Y(45)); g.lineTo(W - P.r, Y(45)); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#f87171'; g.fillText('AeroHalo limit 45 W', P.l + 6, Y(45) - 5);
    const colors = { 3: '#22c55e', 4: '#3b82f6', 5: '#f97316' };
    for (const gap of [3, 4, 5]) {
      g.strokeStyle = colors[gap]; g.lineWidth = 2.5; g.beginPath();
      let first = true;
      for (let v = 4; v <= 16; v += 0.1) {
        const p = powerForVelocity(v, gap / 1000);
        if (p > 100) break;
        if (first) { g.moveTo(X(v), Y(p)); first = false; } else g.lineTo(X(v), Y(p));
      }
      g.stroke();
      g.fillStyle = colors[gap]; g.fillText(`${gap} mm gap`, P.l + 10, P.t + 16 * (gap - 2));
    }
    g.lineWidth = 1;
    const dp = powerForVelocity(10, 0.004);
    g.fillStyle = '#e8eef9'; g.beginPath(); g.arc(X(10), Y(dp), 5, 0, 7); g.fill();
    g.fillText(`design point 10 m/s, ${dp.toFixed(0)} W`, X(10) + 8, Y(dp) + 16);
    const t = this.tel;
    if (t && t.jet > 2 && Number.isFinite(t.dcW)) {
      g.fillStyle = '#facc15'; g.beginPath(); g.arc(X(Math.min(16, t.jet)), Y(Math.min(100, t.dcW)), 7, 0, 7); g.fill();
      g.fillText('live', X(Math.min(16, t.jet)) - 10, Y(Math.min(100, t.dcW)) - 10);
    }
  }

  show() { this.visible = true; this.render(); }
  hide() { this.visible = false; }
}

const pct = (x) => `${Math.round(x * 100)} %`;
