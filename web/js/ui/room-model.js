/**
 * Test room (3.0 x 3.0 x 2.7 m), furniture, people, test-grid markers and a
 * conventional 1200 mm ceiling fan for side-by-side comparison.
 * Three.js axes: x = sim x, z = sim y, y = height.
 */
import * as THREE from 'three';
import { ROOM } from '../core/constants.js';

const m = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

export class RoomModel {
  constructor() {
    this.root = new THREE.Group();
    const W = ROOM.W, D = ROOM.D, H = ROOM.H;

    // floor
    const floorTex = this.floorTexture();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), m('#c8b08a', { map: floorTex }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.name = 'floor';
    this.floor = floor;
    this.root.add(floor);

    // walls (see-through) + edges
    const wallMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false });
    const walls = [
      [[0, H / 2, -D / 2], [0, 0, 0], W], [[0, H / 2, D / 2], [0, Math.PI, 0], W],
      [[-W / 2, H / 2, 0], [0, Math.PI / 2, 0], D], [[W / 2, H / 2, 0], [0, -Math.PI / 2, 0], D],
    ];
    for (const [p, r, w] of walls) {
      const wm = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wallMat);
      wm.position.set(...p); wm.rotation.set(...r);
      this.root.add(wm);
    }
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = H;
    this.ceiling = ceil;
    this.root.add(ceil);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D)), new THREE.LineBasicMaterial({ color: '#64748b' }));
    edges.position.y = H / 2;
    this.root.add(edges);

    // furniture (as on the deck's room circulation slide)
    const wood = m('#8b5a2b'), fabric = m('#7c93b5'), metal = m('#475569', { metalness: 0.5 });
    const table = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.6), wood); top.position.y = 0.74;
    table.add(top);
    for (const [x, z] of [[-0.4, -0.25], [0.4, -0.25], [-0.4, 0.25], [0.4, 0.25]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.72, 0.04), wood); leg.position.set(x, 0.36, z); table.add(leg);
    }
    table.position.set(-0.55, 0, -0.75);
    const sofa = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.42, 0.6), fabric); seat.position.y = 0.21;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.45, 0.15), fabric); back.position.set(0, 0.62, -0.22);
    sofa.add(seat, back);
    sofa.position.set(0.7, 0, -1.15);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 1.6), m('#e5e7eb')); bed.position.set(-1.0, 0.225, 0.6);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.6, 0.8), metal); shelf.position.set(-1.33, 0.8, -0.95);
    for (const o of [table, sofa, bed, shelf]) { o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); this.root.add(o); }

    // 25-point test grid markers at 1.1 m (hidden unless enabled)
    this.gridMarkers = new THREE.Group();
    const n = ROOM.GRID_N;
    const dotGeo = new THREE.SphereGeometry(0.025, 12, 8);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      dot.position.set(-W / 2 + (i + 0.5) * W / n, 1.1, -D / 2 + (j + 0.5) * D / n);
      this.gridMarkers.add(dot);
    }
    this.gridMarkers.visible = false;
    this.root.add(this.gridMarkers);

    // zone sector lines on the floor
    this.zoneLines = new THREE.Group();
    const lineMat = new THREE.LineDashedMaterial({ color: '#64748b', dashSize: 0.06, gapSize: 0.05, transparent: true, opacity: 0.6 });
    for (let i = 0; i < 6; i++) {
      const a = (i * 60 + 30) * Math.PI / 180;
      const r = Math.min(W / 2 / Math.abs(Math.cos(a) || 1e-6), D / 2 / Math.abs(Math.sin(a) || 1e-6));
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.005, 0), new THREE.Vector3(Math.cos(a) * r, 0.005, Math.sin(a) * r)]);
      const l = new THREE.Line(g, lineMat); l.computeLineDistances();
      this.zoneLines.add(l);
    }
    this.root.add(this.zoneLines);

    // people
    this.people = [];
    this.peopleGroup = new THREE.Group();
    this.root.add(this.peopleGroup);

    // conventional fan (comparison)
    this.refFan = this.buildRefFan();
    this.refFan.visible = false;
    this.root.add(this.refFan);
  }

  floorTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#b89a6e'; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      for (let x = (y / 64) % 2 ? -128 : 0; x < 512; x += 256) {
        g.fillStyle = `hsl(32, 35%, ${48 + Math.random() * 10}%)`; g.fillRect(x + 1, y + 1, 254, 62);
      }
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  buildRefFan() {
    const g = new THREE.Group();
    const H = ROOM.H;
    const metal = m('#94a3b8', { metalness: 0.7, roughness: 0.3 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3), metal); rod.position.y = H - 0.15;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.09, 32), m('#f1f5f9')); hub.position.y = H - 0.35;
    g.add(rod, hub);
    this.refBlades = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.008, 0.11), m('#f8fafc'));
      b.position.x = 0.33; b.rotation.x = 0.18;
      const arm = new THREE.Group(); arm.add(b); arm.rotation.y = i * Math.PI * 2 / 3;
      this.refBlades.add(arm);
    }
    this.refBlades.position.y = H - 0.36;
    g.add(this.refBlades);
    return g;
  }

  makePerson(i) {
    const g = new THREE.Group();
    const skin = m('#f1c27d');
    const shirt = m(['#ef4444', '#3b82f6', '#22c55e'][i % 3]);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.75, 6, 12), shirt); body.position.y = 0.92;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), skin); head.position.y = 1.58;
    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.5, 12), m('#1e293b')); legs.position.y = 0.25;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.27, 32), new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.0, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01;
    g.add(body, head, legs, ring);
    g.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.userData.person = g; } });
    g.userData.ring = ring;
    return g;
  }

  /** positions in sim coords [{x,y}] */
  setPeople(list, occupiedZones = []) {
    while (this.people.length < list.length) { const p = this.makePerson(this.people.length); this.people.push(p); this.peopleGroup.add(p); }
    this.people.forEach((p, i) => {
      const q = list[i];
      p.visible = !!q;
      if (!q) return;
      if (!p.userData.dragging) p.position.set(q.x, 0, q.y);
      p.userData.index = i;
      let a = Math.atan2(q.y, q.x) * 180 / Math.PI; if (a < 0) a += 360;
      const z = Math.round(a / 60) % 6;
      p.userData.ring.material.opacity = occupiedZones[z] ? 0.9 : 0;
    });
  }

  setRefFan(on, rpmVisual = 0) { this.refFan.visible = on; this.refSpin = rpmVisual; }
  tick(dt) { if (this.refFan.visible) this.refBlades.rotation.y -= (this.refSpin || 0) * dt; }
}
