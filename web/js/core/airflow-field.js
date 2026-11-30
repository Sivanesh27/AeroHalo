/**
 * Reduced-order room airflow model ("CFD-lite").
 * ---------------------------------------------------------------
 * Not a CFD solver: an engineering jet model that is fast enough to run
 * in a browser 60 times a second and on an ESP32-sized budget. It follows
 * the room circulation drawn in the deck (slide 8): the annular jet hugs
 * the ceiling (Coanda), turns down at the walls, returns across the floor
 * and rises in the centre. Velocities decay with standard wall-jet laws.
 * Calibrate `CAL` against the real CFD / anemometer grid once measured.
 *
 * Coordinates: room centred under the unit. x, y in the floor plane (m),
 * z height above floor (m).
 */
import { ROOM, GEOMETRY, REFERENCE_FAN, CONTROL, zoneCenterDeg } from './constants.js';
import { referenceFan, clamp } from './physics.js';

export const CAL = {
  CORE: 1.6,          // wall-jet decay constant  u/V = CORE * sqrt(b/s)
  SPREAD0: 0.03,      // jet half-width at the slit (m)
  SPREAD: 0.09,       // jet growth rate (m per m)
  TURN_LOSS: 0.82,    // velocity kept at the wall-ceiling corner
  FLOOR_KEEP: 0.85,   // return-flow fraction along the floor
  RISE_KEEP: 0.55,    // central up-flow fraction
  BULK: 0.85,         // bulk recirculation = BULK * sqrt(jet momentum / (rho * room cross-section))
  LIP_DEG: GEOMETRY.LIP_ANGLE_DEG,
};

const DEG = Math.PI / 180;
const R0 = GEOMETRY.HALO_DIA / 2;

/** Distance from room centre to the wall along azimuth phi (rad). */
export function wallDistance(phi, W = ROOM.W, D = ROOM.D) {
  const c = Math.abs(Math.cos(phi)), s = Math.abs(Math.sin(phi));
  return Math.min(c > 1e-6 ? (W / 2) / c : 1e9, s > 1e-6 ? (D / 2) / s : 1e9);
}

/** Angular weight of zone i at azimuth phi (smooth 60-degree sectors, weights sum to 1). */
export function zoneWeights(phi) {
  const w = [];
  let sum = 0;
  for (let i = 0; i < GEOMETRY.ZONES; i++) {
    let d = phi - zoneCenterDeg(i) * DEG;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const x = Math.abs(d) / (60 * DEG); // 0 at centre, 1 at neighbour centre
    const wi = x >= 1 ? 0 : Math.cos(x * Math.PI / 2) ** 2;
    w.push(wi); sum += wi;
  }
  return w.map((v) => v / (sum || 1));
}

export function zoneOfPoint(x, y) {
  let a = Math.atan2(y, x) / DEG;
  if (a < 0) a += 360;
  return Math.round(a / 60) % GEOMETRY.ZONES;
}

/**
 * Build the jet centreline in the (r, z) plane for one zone at azimuth phi.
 * Returns segments [{a:[r,z], b:[r,z], s0, s1, u0, u1, keep}] with velocity along s.
 */
export function jetPath2D(phi, V, deflectDeg, gap, H = ROOM.H) {
  const Rw = wallDistance(phi);
  const zc = H - 0.01;
  const d = clamp(deflectDeg, 0, 45);
  // Separation radius: deflection makes the jet leave the ceiling earlier.
  const rSep = R0 + (Rw - R0) * Math.pow(1 - d / 48, 1.6);
  const alpha = (CAL.LIP_DEG * 0.3 + 1.6 * d) * DEG; // dive angle below horizontal

  const pts = [[R0, zc], [rSep, zc]];
  let r = rSep, z = zc;
  if (alpha > 2 * DEG && rSep < Rw - 0.05) {
    // straight dive until wall or floor
    const tWall = (Rw - 0.05 - r) / Math.cos(alpha);
    const tFloor = (z - 0.08) / Math.sin(alpha);
    const t = Math.min(tWall, tFloor);
    r += t * Math.cos(alpha); z -= t * Math.sin(alpha);
    pts.push([r, z]);
  } else {
    r = Rw - 0.05; pts.push([r, zc - 0.03]); z = zc - 0.03;
  }
  if (z > 0.1) { pts.push([r, 0.08]); z = 0.08; }          // down the wall
  pts.push([0.75, 0.1]);                                    // across the floor
  pts.push([0.55, 1.2]);                                    // slow, broad rise through the room
  pts.push([0.3, H - 0.45]);                                // back toward the intake

  // velocities along the path
  const b = gap;
  const segs = [];
  let s = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], c = pts[k + 1];
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    segs.push({ a, b: c, s0: s, s1: s + L, kind: k });
    s += L;
  }
  const decay = (sv) => {
    const se = sv + 0.02;
    return Math.min(1, CAL.CORE * Math.sqrt(b / se)) * Math.sqrt(R0 / (R0 + sv));
  };
  // Forward jet = all segments before the 3 return segments (floor, rise, back).
  const nJet = segs.length - 3;
  for (let k = 0; k < segs.length; k++) {
    const sg = segs[k];
    if (k < nJet) {
      const loss = k === 0 ? 1 : CAL.TURN_LOSS;
      sg.u0 = V * decay(sg.s0) * loss;
      sg.u1 = V * decay(sg.s1) * loss;
      sg.width0 = CAL.SPREAD0 + CAL.SPREAD * sg.s0;
      sg.width1 = CAL.SPREAD0 + CAL.SPREAD * sg.s1;
    } else {
      const base = segs[nJet - 1].u1;
      const kRet = k - nJet;
      const keep = kRet === 0 ? CAL.FLOOR_KEEP : CAL.RISE_KEEP * (kRet === 1 ? 1 : 0.7);
      sg.u0 = base * keep;
      sg.u1 = base * keep * 0.8;
      sg.width0 = 0.25 + 0.1 * kRet; sg.width1 = sg.width0 + 0.1;
      sg.ret = true;
    }
  }
  return segs;
}

function nearestOnSegs(segs, r, z) {
  let best = null;
  for (const sg of segs) {
    const [ax, az] = sg.a, [bx, bz] = sg.b;
    const dx = bx - ax, dz = bz - az;
    const L2 = dx * dx + dz * dz || 1e-9;
    const t = clamp(((r - ax) * dx + (z - az) * dz) / L2, 0, 1);
    const px = ax + dx * t, pz = az + dz * t;
    const dist = Math.hypot(r - px, z - pz);
    const u = sg.u0 + (sg.u1 - sg.u0) * t;
    const w = sg.width0 + (sg.width1 - sg.width0) * t;
    const val = u * Math.exp(-((dist / w) ** 2));
    if (!best || val > best.val) best = { val, dist, t, sg };
  }
  return best;
}

/**
 * AeroHalo field.
 * @param {object} p  { zones:[{V, deflect, open}], gap, on }
 */
export function aeroHaloField(p) {
  const H = ROOM.H;
  const zones = p.zones;
  const Vmean = zones.reduce((a, z) => a + z.V, 0) / zones.length;
  // Total jet momentum flux (N): the driver of whole-room circulation.
  const segA = p.gap * GEOMETRY.SLIT_OPEN_LENGTH / zones.length;
  const momentum = zones.reduce((a, z) => a + 1.2 * z.V * z.V * segA * (z.open ?? 1), 0);
  const bulk = CAL.BULK * Math.sqrt(momentum / (1.2 * ROOM.W * ROOM.H));
  // Sector-local share: a throttled zone leaves its sector calmer (draft-free).
  const bulkZone = zones.map((z) =>
    CAL.BULK * Math.sqrt((1.2 * z.V * z.V * segA * (z.open ?? 1) * zones.length) / (1.2 * ROOM.W * ROOM.H)));
  const cache = new Map();
  const pathFor = (i, phi) => {
    const key = i + ':' + Math.round(phi * 200);
    let v = cache.get(key);
    if (!v) {
      v = jetPath2D(phi, zones[i].V, zones[i].deflect, p.gap, H);
      if (cache.size > 6000) cache.clear();
      cache.set(key, v);
    }
    return v;
  };
  function speedAt(x, y, z) {
    if (!p.on || Vmean <= 0.01) return 0.02;
    const r = Math.hypot(x, y);
    const phi = Math.atan2(y, x);
    const w = zoneWeights(phi);
    let u = 0;
    for (let i = 0; i < zones.length; i++) {
      if (w[i] < 0.01 || zones[i].V <= 0) continue;
      const hit = nearestOnSegs(pathFor(i, phi), r, z);
      u += w[i] * hit.val;
    }
    // bulk recirculation, a little stronger near walls and floor
    const Rw = wallDistance(phi);
    const nearWall = Math.exp(-(((Rw - r) / 0.5) ** 2));
    const nearFloor = Math.exp(-((z / 0.4) ** 2));
    let local = 0;
    for (let i = 0; i < zones.length; i++) local += w[i] * (0.5 * bulk + 0.5 * bulkZone[i]);
    const bg = local * (0.8 + 0.35 * nearWall + 0.3 * nearFloor);
    return Math.sqrt(u * u + bg * bg);
  }
  return { kind: 'aerohalo', speedAt, pathFor, Vmean, momentum };
}

/**
 * Conventional 1200 mm ceiling fan: downward column that spreads with
 * distance, then flows out across the floor and up the walls.
 * @param {number} step 0..5 (speed setting)
 */
export function referenceFanField(step) {
  const H = ROOM.H;
  const ref = referenceFan(step, REFERENCE_FAN.STEPS);
  const R = REFERENCE_FAN.SWEEP / 2;
  const Q = ref.q / 60;                      // m3/s
  const u0 = Q / (Math.PI * (R * R - 0.1 * 0.1)) * 1.15; // mean axial at blades
  const zFan = H - 0.35;
  function speedAt(x, y, z) {
    if (step <= 0) return 0.02;
    const r = Math.hypot(x, y);
    const dz = Math.max(0.05, zFan - z);
    const Rc = R + 0.16 * dz;
    const uc = u0 * Math.min(1.08, 1.0 / Math.sqrt(1 + 0.12 * dz * dz)) * (R * R) / (Rc * Rc) * 1.9;
    const hub = 1 - 0.55 * Math.exp(-((r / 0.18) ** 2)) * Math.exp(-dz);
    let u = uc * Math.exp(-((r / Rc) ** 4)) * hub;
    // floor spreading
    if (z < 0.5) {
      const rr = Math.max(r, Rc * 0.9);
      u = Math.max(u, uc * 0.55 * (Rc / rr) * Math.exp(-((z / 0.25) ** 2)));
    }
    // up the walls and bulk return
    const phi = Math.atan2(y, x);
    const Rw = wallDistance(phi);
    const nearWall = Math.exp(-(((Rw - r) / 0.3) ** 2));
    const bg = 0.05 * u0 * (0.9 + 0.8 * nearWall);
    return Math.sqrt(u * u + bg * bg);
  }
  return { kind: 'reference', speedAt, u0, delivery: ref.q, power: ref.w };
}

/** 25-point test grid metrics (deck Validation slide). */
export function gridMetrics(field, z = 1.1) {
  const n = ROOM.GRID_N;
  const vals = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -ROOM.W / 2 + (i + 0.5) * ROOM.W / n;
      const y = -ROOM.D / 2 + (j + 0.5) * ROOM.D / n;
      vals.push(field.speedAt(x, y, z));
    }
  }
  return summarize(vals);
}

export function summarize(vals) {
  const n = vals.length;
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  const above = vals.filter((v) => v >= 0.2).length / n;
  const draft = vals.filter((v) => v > 0.8).length / n;
  return {
    values: vals, mean, sd, cv: mean > 0 ? sd / mean : 0,
    min: Math.min(...vals), max: Math.max(...vals),
    fractionAbove02: above, fractionDraft: draft,
    coolingEffectC: coolingEffect(mean),
  };
}

/** Approximate ASHRAE 55 cooling effect (deg C) of elevated air speed. */
export const coolingEffect = (v) => clamp(3.8 * (v - 0.15), 0, 3.0);

/** Sample a horizontal plane for heatmaps. Returns Float32Array n*n row-major (y rows). */
export function samplePlane(field, z, n = 30) {
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -ROOM.W / 2 + (i + 0.5) * ROOM.W / n;
      const y = -ROOM.D / 2 + (j + 0.5) * ROOM.D / n;
      out[j * n + i] = field.speedAt(x, y, z);
    }
  }
  return out;
}

/**
 * Estimated total air delivery (primary + entrained), m3/min, from the jet
 * model at the wall. Used for an *estimated* service value; the deck states
 * entrainment is not assumed in headline numbers, so the UI labels it.
 */
export function estimatedDelivery(primaryQ, gap) {
  const s = 1.1; // ceiling run in a 3 m room
  const uRatio = Math.min(1, CAL.CORE * Math.sqrt(gap / (s + 0.02))) * Math.sqrt(R0 / (R0 + s));
  const w = CAL.SPREAD0 + CAL.SPREAD * s;
  const ratio = (uRatio * w * 0.886 * (R0 + s)) / (gap * R0);
  return { ratio, delivery: primaryQ * ratio * 60 };
}

/** Zone settings from controller vane angles + jet speed. */
export function zonesFromVanes(V, vanes) {
  // throttled zones (negative vane) pass less air; the rest share the flow
  const open = vanes.map((a) => (a < 0 ? clamp(1 - Math.abs(a) / 50, 0.3, 1) : 1));
  const meanOpen = open.reduce((a, b) => a + b, 0) / open.length;
  return vanes.map((a, i) => ({
    V: V * clamp(open[i] / meanOpen, 0, 1.35) * (open[i] < 1 ? open[i] : 1),
    deflect: Math.max(0, a),
    open: open[i],
  }));
}

export const ZONE_SECTOR_RAD = (60 * DEG);
export { CONTROL };
