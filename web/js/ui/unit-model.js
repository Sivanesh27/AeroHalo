/**
 * Procedural 3D model of the AeroHalo unit (all dimensions from the deck).
 * Origin = ceiling plane at the unit centre; the body hangs in -Y.
 * Parts match the exploded view on slide 7:
 *  1 bracket + safety cable, 2 halo plate, 3 electronics deck (ESP32, servos),
 *  4 BLDC motor, 5 centrifugal impeller, 6 plenum + 24 guide vanes,
 *  7 lower shell + slit lip, 8 filter, grille and LED ring.
 */
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

export const ZONE_COLORS = ['#3b82f6', '#22c55e', '#eab308', '#f97316', '#a855f7', '#14b8a6'];

const CLIP = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0); // removes x > 0 half when enabled

function mat(color, o = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide, ...o });
}

function perforatedTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#000';
  const step = 14;
  for (let y = 0; y < 256 + step; y += step * 0.866) {
    const row = Math.round(y / (step * 0.866));
    for (let x = (row % 2) * step / 2; x < 256 + step; x += step) {
      g.beginPath(); g.arc(x, y, step * 0.36, 0, Math.PI * 2); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}

function label(text, cls = 'label3d') {
  const el = document.createElement('div');
  el.className = cls; el.textContent = text;
  return new CSS2DObject(el);
}

export class UnitModel {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'AeroHalo';
    this.parts = {};
    this.explodeOffsets = {};
    this.clipMaterials = [];
    this.labels = [];
    this.rpm = 0;
    this.angle = 0;
    this.ledColor = new THREE.Color('#000');
    this.ledMode = 'off';
    this.vaneAngles = Array(6).fill(8);
    this.build();
  }

  part(name, obj, explodeDy, labelText, anchor) {
    const g = new THREE.Group();
    g.name = name;
    g.add(obj);
    g.userData.baseY = 0;
    this.root.add(g);
    this.parts[name] = g;
    this.explodeOffsets[name] = explodeDy;
    if (labelText) {
      const l = label(labelText);
      l.position.set(...(anchor || [0, 0, 0]));
      g.add(l); this.labels.push(l);
    }
    return g;
  }

  clip(m) { m.clippingPlanes = []; this.clipMaterials.push(m); return m; }

  build() {
    const white = this.clip(mat('#eef2f7', { roughness: 0.35 }));
    const shell = this.clip(mat('#f4f6fa', { roughness: 0.3 }));
    const dark = mat('#1f2937', { metalness: 0.6, roughness: 0.35 });
    const steel = mat('#9ca3af', { metalness: 0.9, roughness: 0.3 });

    /* 1 bracket + safety cable (above the halo plate, inside the ceiling void) */
    {
      const g = new THREE.Group();
      const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.01, 0.05), steel);
      const bar2 = bar1.clone(); bar2.rotation.y = Math.PI / 2;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.12), steel);
      rod.position.y = 0.06;
      const cable = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.003, 6, 24), mat('#cbd5e1', { metalness: 0.8 }));
      cable.position.set(0.12, 0.04, 0); cable.rotation.y = Math.PI / 2;
      g.add(bar1, bar2, rod, cable);
      g.position.y = 0.006;
      this.part('bracket', g, 0.32, '1 Bracket + safety cable', [0, 0.13, 0]);
    }

    /* 2 halo plate (Coanda surface) */
    {
      const geo = new THREE.CylinderGeometry(0.38, 0.38, 0.012, 96);
      const m = new THREE.Mesh(geo, white);
      m.position.y = -0.006;
      m.castShadow = true;
      this.part('halo', m, 0.22, '2 Halo plate (Coanda surface)', [0.36, 0.0, -0.12]);
    }

    /* 3 electronics deck: ring plate, ESP32 PCB, 6 servos */
    {
      const g = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.285, 64), this.clip(mat('#334155', { roughness: 0.6 })));
      deck.rotation.x = -Math.PI / 2; deck.position.y = -0.016;
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.004, 0.05), mat('#166534'));
      pcb.position.set(-0.17, -0.02, 0.06);
      const chip = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.004, 0.018), mat('#9ca3af', { metalness: 0.8 }));
      chip.position.set(-0.17, -0.017, 0.06);
      g.add(deck, pcb, chip);
      this.servos = [];
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.012, 0.012), mat('#2563eb'));
        s.position.set(Math.cos(a) * 0.255, -0.024, Math.sin(a) * 0.255);
        s.rotation.y = -a;
        g.add(s); this.servos.push(s);
      }
      this.part('electronics', g, 0.13, '3 ESP32, driver, 6 servos', [-0.2, 0.0, 0.08]);
      this.pcb = pcb;
    }

    /* 4 BLDC motor */
    {
      const g = new THREE.Group();
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.045, 40), dark);
      can.position.y = -0.045;
      const ribs = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.012, 40, 1, true), mat('#b45309', { metalness: 0.7 }));
      ribs.position.y = -0.05;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.05), steel);
      shaft.position.y = -0.085;
      g.add(can, ribs, shaft);
      this.part('motor', g, 0.06, '4 BLDC motor (24 V)', [0, -0.035, 0]);
      this.motorMesh = can;
    }

    /* 5 backward-curved centrifugal impeller (11 blades, Ø230) */
    {
      const g = new THREE.Group();
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.004, 64), mat('#0ea5e9', { roughness: 0.4 }));
      back.position.y = -0.072;
      const shroud = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.115, 64), mat('#38bdf8', { transparent: true, opacity: 0.55 }));
      shroud.rotation.x = Math.PI / 2; shroud.position.y = -0.105;
      g.add(back, shroud);
      const bladeMat = mat('#e0f2fe');
      for (let i = 0; i < 11; i++) {
        const shape = new THREE.Shape();
        // backward-curved blade: arc from r=0.055 to r=0.113
        const pts = [];
        for (let k = 0; k <= 10; k++) {
          const t = k / 10, r = 0.055 + 0.058 * t, th = -0.75 * t; // curves against rotation
          pts.push([r * Math.cos(th), r * Math.sin(th)]);
        }
        shape.moveTo(pts[0][0], pts[0][1]);
        for (const p of pts) shape.lineTo(p[0], p[1]);
        for (let k = pts.length - 1; k >= 0; k--) {
          const [x, y] = pts[k]; const n = Math.hypot(x, y);
          shape.lineTo(x - (y / n) * 0.004, y + (x / n) * 0.004);
        }
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false });
        geo.rotateX(Math.PI / 2);
        const b = new THREE.Mesh(geo, bladeMat);
        b.position.y = -0.074;
        b.rotation.y = (i / 11) * Math.PI * 2;
        g.add(b);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 24), dark);
      hub.position.y = -0.087;
      g.add(hub);
      this.impeller = g;
      this.part('impeller', g, 0, '5 Centrifugal impeller', [0.06, -0.09, 0.1]);
    }

    /* 6 plenum + 24 guide vanes */
    {
      const g = new THREE.Group();
      const ringMat = mat('#93c5fd', { transparent: true, opacity: 0.18, depthWrite: false });
      const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.07, 64, 1, true), ringMat);
      outer.position.y = -0.055;
      const floor = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.29, 64), ringMat);
      floor.rotation.x = Math.PI / 2; floor.position.y = -0.09;
      g.add(outer, floor);
      const vaneMat = mat('#60a5fa');
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const v = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.002), vaneMat);
        const r = 0.21;
        v.position.set(Math.cos(a) * r, -0.06, Math.sin(a) * r);
        v.rotation.y = -a + 0.5; // swirl-removing angle
        g.add(v);
      }
      this.part('plenum', g, -0.1, '6 Plenum + 24 guide vanes', [-0.27, -0.06, -0.05]);
    }

    /* 7 lower shell + slit lip (lathe profile) */
    {
      const g = new THREE.Group();
      const prof = [
        [0.300, -0.016], [0.302, -0.03], [0.300, -0.065], [0.29, -0.095], [0.265, -0.115],
        [0.22, -0.126], [0.16, -0.13], [0.128, -0.13],
      ].map(([x, y]) => new THREE.Vector2(x, y));
      const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 96), shell);
      body.castShadow = true;
      g.add(body);
      // zone vanes sit in the slit between the lower shell top and the halo plate
      this.vanes = [];
      for (let i = 0; i < 6; i++) {
        const pivot = new THREE.Group();
        const a = i * Math.PI / 3; // zone centre, matches sim azimuth (x toward z)
        pivot.position.set(Math.cos(a) * 0.30, -0.014, Math.sin(a) * 0.30);
        pivot.rotation.y = -a;
        // curved lip segment (56 deg arc, 35 mm wide); pivots about its inner edge (the slit)
        const geo = new THREE.RingGeometry(0.30, 0.335, 20, 1, -28 * Math.PI / 180, 56 * Math.PI / 180);
        geo.rotateX(-Math.PI / 2);
        geo.translate(-0.30, 0, 0);
        const flap = new THREE.Mesh(geo, mat(ZONE_COLORS[i], { emissive: ZONE_COLORS[i], emissiveIntensity: 0.35 }));
        pivot.add(flap);
        const zl = label('Z' + (i + 1), 'label3d zone');
        zl.element.style.color = ZONE_COLORS[i];
        zl.position.set(0.07, -0.02, 0);
        pivot.add(zl); this.labels.push(zl);
        g.add(pivot);
        this.vanes.push(pivot);
      }
      // the slit: thin dark ring under the halo plate edge of the housing
      const slit = new THREE.Mesh(new THREE.TorusGeometry(0.303, 0.0025, 6, 96), mat('#0f172a'));
      slit.rotation.x = Math.PI / 2; slit.position.y = -0.014;
      g.add(slit);
      this.part('shell', g, -0.2, '7 Lower shell + 4 mm slit (6 zones)', [0.3, -0.08, 0.1]);
    }

    /* 8 filter, grille, LED ring */
    {
      const g = new THREE.Group();
      const filter = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.122, 0.01, 48), mat('#d6d3d1', { roughness: 1 }));
      filter.position.y = -0.118;
      const grilleTex = perforatedTexture();
      const grille = new THREE.Mesh(new THREE.CircleGeometry(0.127, 64),
        mat('#475569', { alphaMap: grilleTex, transparent: true, alphaTest: 0.5, metalness: 0.6 }));
      grille.rotation.x = Math.PI / 2; grille.position.y = -0.129;
      const ledMat = new THREE.MeshStandardMaterial({ color: '#111', emissive: '#000', emissiveIntensity: 2.2 });
      const led = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.0055, 10, 96), ledMat);
      led.rotation.x = Math.PI / 2; led.position.y = -0.13;
      g.add(filter, grille, led);
      this.ledMat = ledMat;
      this.filterMesh = filter;
      this.part('intake', g, -0.3, '8 Filter, grille (9.4 mm), LED ring', [0, -0.15, 0.05]);
    }

    // glow light under the unit tinted by the LED ring
    this.glow = new THREE.PointLight('#22d3ee', 0, 1.2);
    this.glow.position.y = -0.2;
    this.root.add(this.glow);

    this.setLabels(false);
  }

  /* ---------- controls ---------- */
  setCutaway(on) { for (const m of this.clipMaterials) { m.clippingPlanes = on ? [CLIP] : []; m.needsUpdate = true; } }

  setExplode(t) {
    this.explodeT = t;
    for (const [name, g] of Object.entries(this.parts)) {
      g.position.y = this.explodeOffsets[name] * 1.35 * t;
    }
  }

  setLabels(on) { this.labelsOn = on; for (const l of this.labels) l.visible = on; }

  setVanes(angles) { this.vaneAngles = angles.slice(); }
  setRpm(rpm) { this.rpm = rpm; }
  setLed(color, mode) { this.ledColor.set(color || '#000'); this.ledMode = mode || 'solid'; }

  highlight(names) {
    this.highlighted = new Set(names || []);
    for (const [name, g] of Object.entries(this.parts)) {
      const on = this.highlighted.has(name);
      g.traverse((o) => {
        if (!o.isMesh || !o.material || !o.material.emissive) return;
        if (o.userData.baseEmissive === undefined) { o.userData.baseEmissive = o.material.emissive.getHex(); o.userData.baseEI = o.material.emissiveIntensity; }
        if (o.material === this.ledMat) return;
        if (on) { o.material.emissive.set('#facc15'); o.material.emissiveIntensity = 0.0; o.userData.hl = true; }
        else { o.material.emissive.setHex(o.userData.baseEmissive); o.material.emissiveIntensity = o.userData.baseEI; o.userData.hl = false; }
      });
    }
  }

  tick(dt, t) {
    // impeller spin (visual speed capped so blades stay readable)
    const visRps = Math.min(this.rpm / 60, 25) * 0.35;
    this.angle -= visRps * Math.PI * 2 * dt;
    if (this.impeller) this.impeller.rotation.y = this.angle;
    // vanes: positive = deflect down/outward, negative = close over slit
    this.vanes.forEach((p, i) => {
      const a = this.vaneAngles[i] ?? 0;
      const target = THREE.MathUtils.degToRad(-a);
      p.rotation.z += (target - p.rotation.z) * Math.min(1, dt * 6);
    });
    // LED ring
    let k = 1;
    if (this.ledMode === 'blink') k = Math.sin(t * 10) > 0 ? 1 : 0.1;
    else if (this.ledMode === 'breathe' || this.ledMode === 'pulse') k = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3));
    else if (this.ledMode === 'dim') k = 0.3;
    else if (this.ledMode === 'off') k = 0;
    let col = this.ledColor.clone();
    if (this.ledMode === 'rainbow') col = new THREE.Color().setHSL((t * 0.5) % 1, 0.9, 0.55);
    this.ledMat.emissive.copy(col).multiplyScalar(k);
    this.glow.color.copy(col); this.glow.intensity = 0.35 * k;
    // highlight pulse
    const hp = 0.25 + 0.25 * Math.sin(t * 4);
    this.root.traverse((o) => { if (o.userData.hl) o.material.emissiveIntensity = hp; });
  }
}
