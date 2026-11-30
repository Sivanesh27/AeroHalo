/**
 * Scene3D: the shared 3D stage used by "How it works" and "Live room".
 * Everything shown is driven by device telemetry, so the 3D view reflects
 * the simulation or the real hardware identically.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { ROOM } from '../core/constants.js';
import { aeroHaloField, referenceFanField, zonesFromVanes, samplePlane } from '../core/airflow-field.js';
import { UnitModel } from './unit-model.js';
import { RoomModel } from './room-model.js';
import { AirflowParticles } from './airflow-particles.js';
import { speedRGB } from './colormap.js';
import { Streamlines } from './streamlines.js';

const H = ROOM.H;
const VIEWS = {
  room: { pos: [4.0, 3.3, 4.4], target: [0, 1.25, 0] },
  unit: { pos: [0.95, 2.25, 1.05], target: [0, 2.6, 0] },
  below: { pos: [0.05, 1.35, 0.55], target: [0, 2.62, 0] },
  side: { pos: [0, 1.4, 4.6], target: [0, 1.35, 0] },
  top: { pos: [0.001, 7.2, 0.01], target: [0, 0, 0] },
  exploded: { pos: [1.5, 2.0, 1.6], target: [0, 2.05, 0] },
};

export class Scene3D {
  constructor(stage) {
    this.stage = stage;
    this.opts = {
      particles: 'all', streams: true, heatmap: true, heatZ: 1.1, labels: false, cutaway: false, explode: 0,
      grid: false, fanKind: 'aerohalo', refStep: 5, peopleEditable: true,
    };
    this.listeners = {};
    this.tel = null;
    this.localPeople = null;

    const r = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.localClippingEnabled = true;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.setClearColor('#070b16');
    stage.prepend(r.domElement);
    this.renderer = r;

    this.labelRenderer = new CSS2DRenderer();
    Object.assign(this.labelRenderer.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    stage.appendChild(this.labelRenderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#070b16', 9, 18);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.02, 60);
    this.camera.position.set(...VIEWS.room.pos);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.target.set(...VIEWS.room.target);
    this.controls.enableDamping = true;
    this.controls.maxDistance = 12; this.controls.minDistance = 0.25;

    // lights
    this.scene.add(new THREE.HemisphereLight('#dbeafe', '#1e293b', 0.9));
    const sun = new THREE.DirectionalLight('#ffffff', 1.4);
    sun.position.set(3, 6, 2); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 12 });
    this.scene.add(sun);
    const fill = new THREE.PointLight('#93c5fd', 0.6, 6); fill.position.set(-1, 2, -1); this.scene.add(fill);

    // ground beyond the room
    const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 48), new THREE.MeshStandardMaterial({ color: '#0b1222' }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.002; this.scene.add(ground);

    this.room = new RoomModel();
    this.scene.add(this.room.root);
    this.unit = new UnitModel();
    this.unit.root.position.y = H;
    this.scene.add(this.unit.root);
    this.particles = new AirflowParticles(window.innerWidth < 700 ? 1400 : 2400);
    this.scene.add(this.particles.points);
    this.streams = new Streamlines();
    this.scene.add(this.streams.root);

    // heatmap plane
    this.heatN = 40;
    this.heatCanvas = document.createElement('canvas');
    this.heatCanvas.width = this.heatCanvas.height = this.heatN;
    this.heatTex = new THREE.CanvasTexture(this.heatCanvas);
    this.heatTex.colorSpace = THREE.SRGBColorSpace;
    this.heatTex.magFilter = THREE.LinearFilter;
    this.heat = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.W, ROOM.D),
      new THREE.MeshBasicMaterial({ map: this.heatTex, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }));
    this.heat.rotation.x = -Math.PI / 2;
    this.heat.position.y = 1.1;
    this.scene.add(this.heat);

    this.clock = new THREE.Clock();
    this.cam = null; // camera tween
    this.explodeNow = 0;
    this.setupPointer();
    new ResizeObserver(() => this.resize()).observe(stage);
    this.resize();
    this.loop();
  }

  on(type, fn) { (this.listeners[type] ||= new Set()).add(fn); }
  fire(type, d) { this.listeners[type]?.forEach((f) => f(d)); }

  attachTo(el) { if (this.stage.parentElement !== el) el.appendChild(this.stage); this.resize(); }

  resize() {
    const w = this.stage.clientWidth || 800, h = this.stage.clientHeight || 500;
    this.renderer.setSize(w, h, false);
    this.labelRenderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  view(name, ms = 1100) {
    const v = VIEWS[name]; if (!v) return;
    this.cam = {
      t: 0, ms,
      p0: this.camera.position.clone(), p1: new THREE.Vector3(...v.pos),
      t0: this.controls.target.clone(), t1: new THREE.Vector3(...v.target),
    };
    this.currentView = name;
  }

  set(o) {
    Object.assign(this.opts, o);
    const op = this.opts;
    this.particles.setMode(op.particles);
    this.streams.root.visible = op.streams && op.particles !== 'none' && op.particles !== 'inside';
    this.heat.visible = op.heatmap && op.fanKind !== 'none';
    this.heat.position.y = op.heatZ;
    this.unit.setLabels(op.labels);
    this.unit.setCutaway(op.cutaway);
    this.unit.highlight(op.highlight || []);
    this.room.gridMarkers.visible = op.grid;
    this.room.gridMarkers.children.forEach((d) => { d.position.y = op.heatZ; });
    const ref = op.fanKind === 'reference';
    this.unit.root.visible = !ref;
    this.room.setRefFan(ref, ref ? op.refStep * 2.2 : 0);
    this.lastFieldKey = null;
    this.rebuildField(true);
    this.fire('options', op);
  }

  /* ---------------- telemetry ---------------- */
  update(tel) {
    this.tel = tel;
    this.unit.setRpm(tel.rpm || 0);
    this.unit.setVanes(tel.vanes || []);
    this.unit.setLed(tel.led?.color, tel.led?.mode);
    // vibration shake (exaggerated so it can be seen)
    this.shake = Math.min(0.012, (tel.vib || 0) * 0.0012);
    if (!this.dragging) {
      const ppl = tel.people || [];
      this.room.setPeople(ppl, tel.occ || []);
      this.localPeople = ppl.map((p) => ({ ...p }));
    }
    this.rebuildField();
  }

  /** Build the air-speed field from telemetry (throttled). */
  rebuildField(force = false) {
    const t = this.tel;
    const now = performance.now();
    if (!force && this.lastBuild && now - this.lastBuild < 350) return;
    const op = this.opts;
    let field;
    if (op.fanKind === 'reference') {
      field = referenceFanField(op.refStep);
      const key = 'ref' + op.refStep;
      if (key !== this.lastFieldKey) { this.particles.setReference(field, op.refStep > 0); this.streams.setReference(field); this.lastFieldKey = key; }
    } else {
      const on = !!t && t.rpm > 50;
      const jet = t ? (t.jet || 0) : 0;
      const zones = zonesFromVanes(jet, t?.vanes || Array(6).fill(8));
      const gap = (t?.gap || 4) / 1000;
      field = aeroHaloField({ zones, gap, on });
      const key = `${on}|${Math.round(jet * 2)}|${(t?.vanes || []).map((v) => Math.round(v / 5)).join(',')}|${gap}`;
      if (key !== this.lastFieldKey) { this.particles.setAeroHalo(zones, gap, on); this.streams.setAeroHalo(zones, gap, on); this.lastFieldKey = key; }
    }
    this.field = field;
    this.lastBuild = now;
    if (this.heat.visible) this.paintHeat(field);
    this.fire('field', field);
  }

  paintHeat(field) {
    const n = this.heatN;
    const vals = samplePlane(field, this.opts.heatZ, n);
    const g = this.heatCanvas.getContext('2d');
    const img = g.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const [r, gg, b] = speedRGB(vals[j * n + i]);
      const k = (j * n + i) * 4;
      img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this.heatTex.needsUpdate = true;
  }

  /* ---------------- people dragging ---------------- */
  setupPointer() {
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const el = this.renderer.domElement;
    const toNdc = (e) => { const r = el.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
    el.addEventListener('pointerdown', (e) => {
      if (!this.opts.peopleEditable) return;
      toNdc(e); ray.setFromCamera(ndc, this.camera);
      const hit = ray.intersectObjects(this.room.peopleGroup.children, true)[0];
      if (!hit) return;
      this.dragging = hit.object.userData.person;
      this.dragging.userData.dragging = true;
      this.controls.enabled = false;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      toNdc(e); ray.setFromCamera(ndc, this.camera);
      const p = new THREE.Vector3();
      if (ray.ray.intersectPlane(floorPlane, p)) {
        p.x = THREE.MathUtils.clamp(p.x, -1.4, 1.4); p.z = THREE.MathUtils.clamp(p.z, -1.4, 1.4);
        this.dragging.position.set(p.x, 0, p.z);
      }
    });
    const end = () => {
      if (!this.dragging) return;
      const i = this.dragging.userData.index;
      this.dragging.userData.dragging = false;
      if (this.localPeople?.[i]) { this.localPeople[i] = { x: +this.dragging.position.x.toFixed(2), y: +this.dragging.position.z.toFixed(2) }; }
      this.dragging = null;
      this.controls.enabled = true;
      this.fire('people', this.localPeople || []);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  addPerson() {
    const list = (this.localPeople || []).slice();
    if (list.length >= 3) return;
    const a = Math.random() * Math.PI * 2;
    list.push({ x: +(Math.cos(a) * 0.9).toFixed(2), y: +(Math.sin(a) * 0.9).toFixed(2) });
    this.fire('people', list);
  }
  removePerson() { const list = (this.localPeople || []).slice(0, -1); this.fire('people', list); }

  /* ---------------- render loop ---------------- */
  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    if (document.hidden || !this.stage.isConnected || this.stage.offsetParent === null) return;
    if (this.cam) {
      if (!this.cam.start) this.cam.start = performance.now();
      const k = Math.min(1, (performance.now() - this.cam.start) / this.cam.ms);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      this.camera.position.lerpVectors(this.cam.p0, this.cam.p1, e);
      this.controls.target.lerpVectors(this.cam.t0, this.cam.t1, e);
      if (k >= 1) this.cam = null;
    }
    // explode animation (unit drops below the ceiling so every part is visible)
    this.explodeNow += (this.opts.explode - this.explodeNow) * Math.min(1, dt * 3);
    this.unit.setExplode(this.explodeNow);
    this.unit.root.position.y = H - 0.6 * this.explodeNow;
    this.room.ceiling.visible = this.explodeNow < 0.05;
    this.unit.parts.bracket.visible = this.explodeNow > 0.05;
    // vibration shake
    const s = this.shake || 0;
    this.unit.root.position.x = s ? (Math.random() - 0.5) * s : 0;
    this.unit.root.position.z = s ? (Math.random() - 0.5) * s : 0;

    this.unit.tick(dt, t);
    this.room.tick(dt);
    this.particles.material.size = Math.min(0.045, Math.max(0.01, this.camera.position.distanceTo(this.controls.target) * 0.008));
    this.particles.tick(dt);
    this.streams.tick(dt);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
  }
}
