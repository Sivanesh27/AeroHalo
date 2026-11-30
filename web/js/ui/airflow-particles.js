/**
 * Airflow particles: dots that travel along the modelled air paths.
 *  - AeroHalo: intake -> filter -> impeller -> plenum -> slit -> Coanda along
 *    the ceiling -> down the walls -> across the floor -> up the middle.
 *    Some dots start in the room and get pulled into the jet (entrainment).
 *  - Conventional fan: down the column -> out across the floor -> up the walls.
 * Colour = local air speed (same scale as the heatmap).
 */
import * as THREE from 'three';
import { ROOM, GEOMETRY } from '../core/constants.js';
import { jetPath2D, wallDistance } from '../core/airflow-field.js';
import { speedColor } from './colormap.js';

const H = ROOM.H;
const AZ_PER_ZONE = 10;

function polyline(rz, speeds, widths) {
  const pts = rz.map(([r, z]) => ({ r, z }));
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i].r - pts[i - 1].r, pts[i].z - pts[i - 1].z));
  return { pts, L, len: L[L.length - 1], speeds, widths };
}

/** densify a list of [r,z] points with per-point speed/width */
function densify(points, step = 0.05) {
  const out = [], sp = [], wd = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b.r - a.r, b.z - a.z) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([a.r + (b.r - a.r) * t, a.z + (b.z - a.z) * t]);
      sp.push(a.u + (b.u - a.u) * t);
      wd.push(a.w + (b.w - a.w) * t);
    }
  }
  const l = points[points.length - 1];
  out.push([l.r, l.z]); sp.push(l.u); wd.push(l.w);
  return polyline(out, sp, wd);
}

export class AirflowParticles {
  constructor(count = 2400) {
    this.count = count;
    this.mode = 'all';           // all | inside | none
    this.kind = 'aerohalo';      // aerohalo | reference
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.material = new THREE.PointsMaterial({
      size: 0.045, vertexColors: true, transparent: true, opacity: 0.9,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, map: dotTexture(),
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.p = [];
    for (let i = 0; i < count; i++) {
      this.p.push({
        zone: i % 6, az: Math.floor(Math.random() * AZ_PER_ZONE), f: Math.random(),
        off: (Math.random() + Math.random() + Math.random() - 1.5) / 1.5, jit: Math.random() - 0.5,
        entrained: Math.random() < 0.22, refAz: Math.random() * Math.PI * 2, r0: 0.15 + Math.random() * 0.45,
      });
    }
    this.paths = null;
    this.on = false;
    this.speedScale = 1;
  }

  /** Rebuild paths for AeroHalo zones [{V, deflect, open}] */
  setAeroHalo(zones, gap, on) {
    this.kind = 'aerohalo';
    this.on = on;
    const paths = [];
    for (let z = 0; z < 6; z++) {
      const row = [];
      const V = Math.max(zones[z].V, 0.3);
      for (let a = 0; a < AZ_PER_ZONE; a++) {
        const phi = (z * 60 - 28 + (a + 0.5) * 56 / AZ_PER_ZONE) * Math.PI / 180;
        const segs = jetPath2D(phi, V, zones[z].deflect, gap, H);
        // inside the unit (r, absolute height)
        const qIn = Math.max(0.12 * V, 0.6);
        const inside = [
          { r: 0.12, z: H - 0.4, u: qIn * 0.4, w: 0.12 },
          { r: 0.06, z: H - 0.2, u: qIn * 0.6, w: 0.05 },
          { r: 0.05, z: H - 0.135, u: qIn, w: 0.03 },
          { r: 0.04, z: H - 0.095, u: qIn * 1.4, w: 0.015 },
          { r: 0.115, z: H - 0.085, u: V * 0.55, w: 0.01 },
          { r: 0.24, z: H - 0.06, u: V * 0.35, w: 0.012 },
          { r: 0.29, z: H - 0.03, u: V * 0.5, w: 0.006 },
          { r: 0.303, z: H - 0.014, u: V, w: 0.002 },
          { r: GEOMETRY.HALO_DIA / 2, z: H - 0.012, u: V * 0.98, w: 0.004 },
        ];
        const outside = [];
        for (const sg of segs) {
          outside.push({ r: sg.a[0], z: sg.a[1], u: sg.u0, w: sg.width0 });
        }
        const last = segs[segs.length - 1];
        outside.push({ r: last.b[0], z: last.b[1], u: last.u1, w: last.width1 });
        outside[0].z = H - 0.012;
        // join return flow back into the intake
        const loop = [...inside, ...outside.slice(1), { r: 0.14, z: H - 0.42, u: outside[outside.length - 1].u, w: 0.15 }];
        const pl = densify(loop);
        pl.phi = phi;
        pl.insideLen = pl.L[inside.length - 1];
        row.push(pl);
      }
      paths.push(row);
    }
    this.paths = paths;
  }

  /** Conventional fan paths from a field */
  setReference(field, on) {
    this.kind = 'reference';
    this.on = on;
    const rows = [];
    for (let a = 0; a < 36; a++) {
      const phi = (a / 36) * Math.PI * 2;
      const Rw = wallDistance(phi) - 0.08;
      const row = [];
      for (const r0 of [0.2, 0.35, 0.5]) {
        const pts = [
          [r0, H - 0.36], [r0 * 1.15 + 0.05, 1.6], [r0 * 1.3 + 0.12, 0.5], [r0 * 1.5 + 0.3, 0.1],
          [Rw, 0.1], [Rw, 1.3], [Rw, H - 0.12], [0.8, H - 0.08], [r0 + 0.05, H - 0.25],
        ];
        const loop = pts.map(([r, z]) => {
          const x = Math.cos(phi) * r, y = Math.sin(phi) * r;
          return { r, z, u: Math.max(0.05, field.speedAt(x, y, z)), w: 0.08 + 0.05 * (H - z) };
        });
        loop.push(loop[0]);
        const pl = densify(loop, 0.06);
        pl.phi = phi; pl.insideLen = 0;
        row.push(pl);
      }
      rows.push(row);
    }
    this.paths = rows;
  }

  setMode(mode) { this.mode = mode; this.points.visible = mode !== 'none'; }

  tick(dt) {
    if (!this.paths || this.mode === 'none') return;
    const pos = this.pos, col = this.col;
    const c = new THREE.Color();
    const inside = this.mode === 'inside';
    for (let i = 0; i < this.count; i++) {
      const q = this.p[i];
      let path;
      if (this.kind === 'aerohalo') path = this.paths[q.zone][q.az];
      else path = this.paths[i % this.paths.length][i % 3];
      const len = inside ? path.insideLen + 0.12 : path.len;
      let s = q.f * path.len;
      // find segment
      const L = path.L;
      let k = q.k || 0;
      if (k >= L.length - 1 || L[k] > s) k = 0;
      while (k < L.length - 2 && L[k + 1] < s) k++;
      q.k = k;
      const t = (s - L[k]) / Math.max(1e-6, L[k + 1] - L[k]);
      const u = path.speeds[k] + (path.speeds[k + 1] - path.speeds[k]) * t;
      const w = path.widths[k] + (path.widths[k + 1] - path.widths[k]) * t;
      const a = path.pts[k], b = path.pts[k + 1];
      let r = a.r + (b.r - a.r) * t, z = a.z + (b.z - a.z) * t;
      // lateral spread perpendicular to the path in the (r,z) plane
      const dr = b.r - a.r, dz = b.z - a.z, dl = Math.hypot(dr, dz) || 1;
      let off = q.off * w * 0.6;
      if (q.entrained && this.kind === 'aerohalo' && q.spawn !== undefined) {
        const prog = (s - q.spawn) / 0.7;
        if (prog >= 0 && prog < 1) off -= (1 - prog) * (1 - prog) * 0.5; // starts in the room, pulled into the jet
      }
      r += (-dz / dl) * off; z += (dr / dl) * off;
      z = Math.min(H - 0.004, Math.max(0.01, z));
      const phi = path.phi + q.jit * (this.kind === 'aerohalo' ? 0.1 : 0.17) * Math.min(1, s / 0.6 + 0.2);
      pos[i * 3] = Math.cos(phi) * r; pos[i * 3 + 1] = z; pos[i * 3 + 2] = Math.sin(phi) * r;

      // advance (visual speed compresses 0.05..12 m/s into a watchable range)
      const vis = this.on ? (0.32 + 0.3 * Math.sqrt(Math.max(u, 0))) * this.speedScale : 0.015;
      let sNew = s + vis * dt;
      if (sNew > len) sNew = inside ? 0 : sNew - path.len;
      // entrained dots: start somewhere in the room under the jet
      if (!inside && this.kind === 'aerohalo' && q.entrained && sNew < path.insideLen) {
        sNew = path.insideLen + 0.08 + Math.random() * 0.8;
        q.spawn = sNew;
      }
      q.f = sNew / path.len;

      speedColor(u, c);
      if (q.entrained && this.kind === 'aerohalo' && s < path.insideLen + 1.2) c.lerp(new THREE.Color('#fb923c'), 0.55);
      const dim = this.on ? 1 : 0.25;
      col[i * 3] = c.r * dim; col[i * 3 + 1] = c.g * dim; col[i * 3 + 2] = c.b * dim;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.4, 'rgba(255,255,255,.7)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
