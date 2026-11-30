/**
 * Animated flow lines: one glowing tube per zone that follows the jet path
 * (slit -> ceiling -> wall -> floor -> back up the middle). Moving stripes
 * show direction and speed. Much easier to read than dots for a lay viewer.
 */
import * as THREE from 'three';
import { ROOM } from '../core/constants.js';
import { jetPath2D, wallDistance } from '../core/airflow-field.js';
import { ZONE_COLORS } from './unit-model.js';

const H = ROOM.H;

let stripeCanvas = null;
function stripeTexture() {
  if (stripeCanvas) { const t = new THREE.CanvasTexture(stripeCanvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  const c = document.createElement('canvas'); c.width = 64; c.height = 8;
  stripeCanvas = c;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 64, 0);
  grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.7, 'rgba(255,255,255,.95)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 8);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function tube(points3, radius, color, opacity) {
  const curve = new THREE.CatmullRomCurve3(points3, false, 'centripetal', 0.2);
  const len = curve.getLength();
  const geo = new THREE.TubeGeometry(curve, Math.max(20, Math.round(len * 40)), radius, 6, false);
  const tex = stripeTexture();
  tex.repeat.set(len / 0.35, 1);
  const mat = new THREE.MeshBasicMaterial({ color, map: tex, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const m = new THREE.Mesh(geo, mat);
  m.userData.tex = tex;
  return m;
}

const to3 = (phi, r, z) => new THREE.Vector3(Math.cos(phi) * r, z, Math.sin(phi) * r);

export class Streamlines {
  constructor() {
    this.root = new THREE.Group();
    this.speed = 0;
  }

  clear() {
    for (const c of this.root.children) { c.geometry.dispose(); c.material.map.dispose(); c.material.dispose(); }
    this.root.clear();
  }

  setAeroHalo(zones, gap, on) {
    this.clear();
    this.speed = on ? 0.25 + 0.12 * Math.sqrt(Math.max(...zones.map((z) => z.V))) : 0;
    zones.forEach((z, i) => {
      const phi = i * Math.PI / 3;
      const segs = jetPath2D(phi, Math.max(z.V, 0.5), z.deflect, gap, H);
      const nJet = segs.length - 3;
      const jet = [to3(phi, 0.30, H - 0.014)];
      for (let k = 0; k < nJet; k++) jet.push(to3(phi, segs[k].b[0], k === 0 ? H - 0.03 : segs[k].b[1]));
      const ret = [jet[jet.length - 1]];
      for (let k = nJet; k < segs.length; k++) ret.push(to3(phi, segs[k].b[0], segs[k].b[1]));
      ret.push(to3(phi, 0.05, H - 0.2));
      const open = z.open ?? 1;
      const op = on ? 0.35 + 0.55 * open : 0.08;
      this.root.add(tube(jet, 0.01 + 0.012 * open, ZONE_COLORS[i], op));
      this.root.add(tube(ret, 0.008, '#94a3b8', on ? 0.25 : 0.05));
    });
  }

  setReference(field) {
    this.clear();
    this.speed = 0.6;
    for (let i = 0; i < 6; i++) {
      const phi = i * Math.PI / 3 + 0.3;
      const Rw = wallDistance(phi) - 0.08;
      const pts = [[0.35, H - 0.37], [0.42, 1.4], [0.6, 0.35], [1.0, 0.1], [Rw, 0.1], [Rw, H - 0.15], [0.8, H - 0.08], [0.4, H - 0.3]]
        .map(([r, z]) => to3(phi, r, z));
      this.root.add(tube(pts, 0.014, '#e2e8f0', 0.55));
    }
    void field;
  }

  tick(dt) {
    if (!this.root.visible) return;
    for (const m of this.root.children) m.userData.tex.offset.x -= this.speed * dt * 2.2;
  }
}
