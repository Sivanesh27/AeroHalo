/** Lightweight rolling line chart on <canvas> (no chart library needed). */
import { h } from './dom.js';

export class LineChart {
  /**
   * @param {object} o { title, unit, series:[{key,label,color}], min, max, lines:[{v,color,label}], windowS }
   */
  constructor(o) {
    this.o = { windowS: 120, ...o };
    this.data = [];
    this.canvas = h('canvas');
    this.valueEl = h('span');
    this.el = h('div.chart-box', h('div.t', h('span', o.title), this.valueEl), this.canvas);
    this.dirty = true;
  }

  push(t, values) {
    this.data.push({ t, v: values });
    const cut = t - this.o.windowS * 1000;
    while (this.data.length && this.data[0].t < cut) this.data.shift();
    const last = this.o.series.map((s) => {
      const v = values[s.key];
      return Number.isFinite(v) ? `${s.label ? s.label + ' ' : ''}${v.toFixed(this.o.digits ?? 1)}` : '–';
    }).join(' · ');
    this.valueEl.textContent = `${last} ${this.o.unit || ''}`;
    this.dirty = true;
  }

  clear() { this.data = []; this.dirty = true; }

  draw() {
    if (!this.dirty || !this.canvas.isConnected) return;
    this.dirty = false;
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth || 300, hh = c.clientHeight || 120;
    if (c.width !== w * dpr) { c.width = w * dpr; c.height = hh * dpr; }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    const pad = { l: 34, r: 6, t: 6, b: 16 };
    let min = this.o.min, max = this.o.max;
    if (min === undefined || max === undefined) {
      let lo = Infinity, hi = -Infinity;
      for (const d of this.data) for (const s of this.o.series) { const v = d.v[s.key]; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
      if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
      if (min === undefined) min = Math.floor(lo - (hi - lo) * 0.1);
      if (max === undefined) max = Math.ceil(hi + (hi - lo) * 0.1 + 1e-6);
    }
    for (const l of this.o.lines || []) max = Math.max(max, l.v * 1.08);
    const X = (t) => pad.l + (w - pad.l - pad.r) * (1 - (now - t) / (this.o.windowS * 1000));
    const Y = (v) => pad.t + (hh - pad.t - pad.b) * (1 - (v - min) / (max - min || 1));
    const now = this.data.length ? this.data[this.data.length - 1].t : Date.now();
    // grid
    g.strokeStyle = '#24324f'; g.fillStyle = '#5d6d8e'; g.font = '10px Inter, sans-serif'; g.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const v = min + (max - min) * i / 3, y = Y(v);
      g.beginPath(); g.moveTo(pad.l, y); g.lineTo(w - pad.r, y); g.stroke();
      g.fillText(Math.abs(max - min) < 5 ? v.toFixed(1) : Math.round(v), 2, y + 3);
    }
    g.fillText('-2 min', pad.l, hh - 3); g.fillText('now', w - 26, hh - 3);
    // threshold lines
    for (const l of this.o.lines || []) {
      g.strokeStyle = l.color; g.setLineDash([4, 3]);
      g.beginPath(); g.moveTo(pad.l, Y(l.v)); g.lineTo(w - pad.r, Y(l.v)); g.stroke();
      g.setLineDash([]); g.fillStyle = l.color; g.fillText(l.label, w - pad.r - g.measureText(l.label).width - 2, Y(l.v) - 3);
    }
    // series
    for (const s of this.o.series) {
      g.strokeStyle = s.color; g.lineWidth = 2; g.beginPath();
      let started = false;
      for (const d of this.data) {
        const v = d.v[s.key];
        if (!Number.isFinite(v)) { started = false; continue; }
        const x = X(d.t), y = Y(Math.max(min, Math.min(max, v)));
        if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
      }
      g.stroke();
    }
  }
}
