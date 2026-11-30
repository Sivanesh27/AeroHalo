/**
 * AeroHalo web app entry point.
 * Wires the DeviceLink (simulation or hardware) to every view.
 */
import { DeviceLink } from './transports/device-link.js';
import { Scene3D } from './ui/scene3d.js';
import { Dashboard } from './ui/dashboard.js';
import { Story } from './ui/story.js';
import { Compare } from './ui/compare.js';
import { TestBench } from './ui/testbench.js';
import { Assistant } from './ui/assistant.js';
import { ConnectDialog } from './ui/connect-dialog.js';
import { FanControls } from './ui/fan-controls.js';
import { h, $, $$, toast, fmt, seg } from './ui/dom.js';
import { gridMetrics } from './core/airflow-field.js';

const link = new DeviceLink();
window.aerohalo = { link }; // handy for debugging in the browser console

const scene = new Scene3D($('#stage'));
const dashboard = new Dashboard(link);
const compare = new Compare(link);
const testbench = new TestBench(link);
const assistant = new Assistant(link);
const connect = new ConnectDialog(link);
const roomControls = new FanControls(link, { compact: true });
$('#roomControls').append(roomControls.el);

/* ---------------- views / tabs ---------------- */
const views = ['story', 'room', 'dashboard', 'compare', 'testbench', 'assistant', 'build'];
let current = null;
const ctx = { link, scene, go: (v) => show(v), openConnect: () => connect.open() };
const story = new Story(ctx);
void testbench; void assistant;

function show(v) {
  if (!views.includes(v)) v = 'story';
  if (v === current) return;
  current = v;
  $$('.view').forEach((el) => el.classList.toggle('active', el.id === 'view-' + v));
  $$('#tabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
  if (v === 'story') { scene.attachTo($('#slot-story')); $('#stageToolbar').classList.add('hidden'); $('#stageHint').classList.add('hidden'); story.activate(); }
  if (v === 'room') { scene.attachTo($('#slot-room')); $('#stageToolbar').classList.remove('hidden'); $('#stageHint').classList.remove('hidden'); applyRoom(); }
  if (v !== 'story' && v !== 'room') scene.attachTo($('#slot-story')); // parked inside a hidden view = not rendered
  if (v === 'compare') compare.show(); else compare.hide();
}
$$('#tabs .tab').forEach((b) => { b.onclick = () => show(b.dataset.view); });
window.addEventListener('hashchange', () => show(location.hash.slice(1)));

/* ---------------- live room toolbar ---------------- */
const roomOpts = { particles: 'all', heatmap: true, heatZ: 1.1, labels: false, cutaway: false, explode: 0, highlight: [], grid: false, fanKind: 'aerohalo', refStep: 5, peopleEditable: true };
function applyRoom() { scene.set(roomOpts); scene.view(roomOpts.explode ? 'exploded' : 'room'); syncToolbar(); }
const tb = $('#stageToolbar');
const chip = (label, on, fn, title) => { const b = h('button.chip', { type: 'button', title, onclick: fn }, label); b.dataset.on = on; return b; };
const toggles = {
  particles: chip('Air dots', 'particles', () => { roomOpts.particles = roomOpts.particles === 'none' ? 'all' : 'none'; applyRoomOpts(); }),
  heatmap: chip('Speed map', 'heatmap', () => { roomOpts.heatmap = !roomOpts.heatmap; applyRoomOpts(); }),
  grid: chip('25 test points', 'grid', () => { roomOpts.grid = !roomOpts.grid; applyRoomOpts(); }),
  cutaway: chip('Cut-away', 'cutaway', () => { roomOpts.cutaway = !roomOpts.cutaway; applyRoomOpts(); }),
  labels: chip('Labels', 'labels', () => { roomOpts.labels = !roomOpts.labels; applyRoomOpts(); }),
  explode: chip('Exploded', 'explode', () => { roomOpts.explode = roomOpts.explode ? 0 : 1; roomOpts.particles = roomOpts.explode ? 'none' : 'all'; applyRoomOpts(); scene.view(roomOpts.explode ? 'exploded' : 'unit'); }),
};
const heightSeg = seg([[0.1, '0.1 m'], [0.6, '0.6 m'], [1.1, '1.1 m'], [2.0, '2.0 m']], 1.1, (v) => { roomOpts.heatZ = +v; heightSeg.set(v); $('#legendH').textContent = `at ${v} m`; applyRoomOpts(); });
const fanSeg = seg([['aerohalo', 'AeroHalo'], ['reference', 'Normal fan']], 'aerohalo', (v) => { roomOpts.fanKind = v; fanSeg.set(v); applyRoomOpts(); });
tb.append(
  ...['room', 'unit', 'below', 'side', 'top'].map((v) => chip({ room: '🏠 Room', unit: '🔍 Unit', below: '⬆ From below', side: '↔ Side', top: '⬇ Top' }[v], '', () => scene.view(v))),
  ...Object.values(toggles), heightSeg, fanSeg,
  chip('+ Person', '', () => scene.addPerson()), chip('− Person', '', () => scene.removePerson()),
);
function applyRoomOpts() { scene.set(roomOpts); syncToolbar(); }
function syncToolbar() {
  toggles.particles.classList.toggle('on', roomOpts.particles !== 'none');
  for (const k of ['heatmap', 'grid', 'cutaway', 'labels']) toggles[k].classList.toggle('on', !!roomOpts[k]);
  toggles.explode.classList.toggle('on', !!roomOpts.explode);
}

/* people dragged / added in 3D -> simulation (hardware positions come from the radar) */
scene.on('people', (list) => {
  if (link.isSim) link.command('sim', { k: 'people', v: list }).catch((e) => toast(e.message, 'warn'));
  else toast('With real hardware, people positions come from the mmWave radar.', 'warn');
});

/* room comfort tiles from the current field */
scene.on('field', (field) => {
  if (current !== 'room') return;
  const m = gridMetrics(field, 1.1);
  const tile = (k, v, u, hint, cls = '') => h('div.tile' + cls, h('div.k', k), h('div', h('span.v', v), h('span.u', u)), h('div.hint', hint));
  $('#roomComfort').replaceChildren(
    tile('Mean at 1.1 m', fmt(m.mean, 2), 'm/s', 'target ≥ 0.30', m.mean >= 0.3 ? '' : '.warn'),
    tile('Points ≥ 0.2', Math.round(m.fractionAbove02 * 100), '%', 'target ≥ 80 %', m.fractionAbove02 >= 0.8 ? '' : '.warn'),
    tile('Evenness CV', fmt(m.cv, 2), '', 'target ≤ 0.6', m.cv <= 0.6 ? '' : '.warn'),
    tile('Feels cooler by', fmt(m.coolingEffectC, 1), '°C', 'approx. ASHRAE 55'),
  );
});

/* ---------------- telemetry fan-out ---------------- */
const STATUS_SHORT = { OFF: 'Off', STARTING: 'Starting', RUNNING: 'Running', DERATED: 'Derated (hot)', REDUCED: 'Slowed: intake blocked', FAULT: 'Stopped: fault', SAFE_STOP: 'Safe stop' };
link.on('tel', (t) => {
  scene.update(t);
  dashboard.update(t);
  roomControls.update(t);
  compare.updateLive(t);
  const src = $('#roomSrc'); src.textContent = t.sim ? 'SIMULATION' : 'HARDWARE'; src.className = 'badge ' + (t.sim ? 'sim' : 'hw');
  const col = t.led?.color || '#000';
  $('#stageStatus').innerHTML = `<div class="row" style="gap:8px"><span class="dot" style="background:${col};box-shadow:0 0 8px ${col}"></span><b>${STATUS_SHORT[t.status] || t.status}</b></div>
    <div class="muted">${t.rpm} rpm · jet ${fmt(t.jet, 1)} m/s · ${fmt(t.wallW, 0)} W</div>
    <div class="muted">room ${fmt(t.roomC, 1)} °C · motor ${fmt(t.motorC, 0)} °C · vib ${fmt(t.vib, 2)}</div>`;
});
link.on('evt', (e) => {
  dashboard.logEvent(e);
  if (e.lvl === 'fault' || e.lvl === 'warn') toast(e.msg, e.lvl, 6000);
});
let simStarted = false;
link.on('hello', (m) => {
  // the simulated fan starts running so the demo is alive; real hardware always boots OFF for safety
  if (m.sim && m.id === 'AH-SIM' && !simStarted) { simStarted = true; link.command('power', { on: true }).catch(() => {}); }
  dashboard.logEvent({ lvl: 'info', msg: `Connected to ${m.sim ? 'simulated' : 'hardware'} AeroHalo ${m.id} (firmware ${m.fw})` });
});
link.on('error', (m) => toast(m.msg || 'Error', 'fault'));

/* ---------------- start ---------------- */
show(location.hash.slice(1) || 'story');
connect.auto();
