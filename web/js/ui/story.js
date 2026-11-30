/**
 * "How it works" guided tour, written for non-technical viewers.
 * Each step moves the camera, cuts/explodes the model, highlights parts,
 * and offers "Try it" buttons that drive the live (simulated) fan.
 */
import { h, $ } from './dom.js';

const BASE = { particles: 'all', heatmap: false, heatZ: 1.1, labels: false, cutaway: false, explode: 0, highlight: [], grid: false, fanKind: 'aerohalo', refStep: 5 };

export function storySteps(ctx) {
  const sim = (k, v) => ctx.link.command('sim', { k, v });
  const cmd = (c, a) => ctx.link.command(c, a);
  return [
    {
      title: 'Meet AeroHalo', view: 'room', scene: { heatmap: true },
      text: 'A ceiling fan with <b>no blades you can touch</b>. Instead of big spinning blades, a small fan hidden inside a smooth housing blows a thin ring of air along the ceiling. The air spreads across the whole room, falls down the walls and comes back across the floor.',
      facts: [['0', 'reachable moving parts'], ['6', 'steerable air zones'], ['5', 'safety sensors'], ['≤45 W', 'power target']],
      why: 'Safer in low rooms, classrooms, hospitals and homes with children; nothing to collect dust; and it can steer air where it is (or is not) wanted.',
      setup: () => cmd('power', { on: true }).catch(() => {}),
    },
    {
      title: 'The problem with normal fans', view: 'room', scene: { fanKind: 'reference', heatmap: true },
      text: 'A normal ceiling fan is cheap and moves lots of air, but its <b>exposed blades</b> can hit a raised hand or a tall object in a low room. Blades gather dust, are hard to clean, and can wobble. The air comes down as one strong column, strong right underneath and weak in the corners.',
      facts: [['70–75 W', 'old induction fan'], ['28–35 W', '5-star BLDC fan'], ['1.2 m', 'blade sweep']],
      why: 'Notice the hot spot under the fan in the colour map, and weak air at the edges.',
    },
    {
      title: '1 · Air comes in safely', view: 'below', scene: { particles: 'inside', highlight: ['intake'], labels: true },
      text: 'Room air is sucked in through the <b>grille in the centre</b> and a washable <b>pre-filter</b>. The grille holes are only 9.4 mm, smaller than the 12.5 mm "test finger" used in safety standards, so fingers cannot reach anything inside.',
      facts: [['9.4 mm', 'grille hole'], ['12.5 mm', 'test finger'], ['washable', 'pre-filter']],
      why: 'The filter also keeps dust off the fan and the ceiling. When it gets dirty, AeroHalo notices by itself (see the safety step).',
    },
    {
      title: '2 · A hidden fan wheel pushes the air', view: 'unit', scene: { particles: 'inside', cutaway: true, highlight: ['impeller', 'motor'], labels: true },
      text: 'Inside sits a <b>centrifugal impeller</b>, a wheel with 11 curved blades, driven by a quiet 24 V brushless (BLDC) motor. It flings the air outward and builds up pressure, like a hair-dryer fan. It is completely enclosed; you are looking through a cut-away.',
      facts: [['230 mm', 'impeller'], ['11', 'backward-curved blades'], ['~1500', 'rpm'], ['24 V', 'safe low voltage']],
      why: 'Backward-curved blades are efficient and quiet, and a small, balanced wheel vibrates far less than 1.2 m blades.',
    },
    {
      title: '3 · Spreading the push all round', view: 'unit', scene: { particles: 'inside', cutaway: true, highlight: ['plenum'], labels: true },
      text: 'The pressurised air enters a ring-shaped chamber (the <b>plenum</b>) with <b>24 guide vanes</b>. They straighten the swirl and even out the pressure, so air leaves equally all around the circle instead of all on one side.',
      facts: [['24', 'guide vanes'], ['360°', 'even outlet']],
      why: 'Even pressure = even cooling around the room, and less whistling noise.',
    },
    {
      title: '4 · Out through a thin ring slit', view: 'unit', scene: { particles: 'all', highlight: ['shell'], labels: true },
      text: 'The air shoots out of a <b>4 mm slit</b> around the top of the housing as a fast, thin sheet (about 10 m/s). The slit is divided into <b>6 zones</b>, each with its own small motorised flap (vane) that can aim its jet or slow it down.',
      facts: [['4 mm', 'slit (3–5 mm shims)'], ['10 m/s', 'jet speed'], ['1.78 m', 'slit length'], ['6', 'zones']],
      why: 'A 4 mm slit is far too narrow for a finger, and the fast jet is what drives the whole room.',
    },
    {
      title: '5 · The Coanda effect: air sticks to the ceiling', view: 'side', scene: { particles: 'all', highlight: ['halo'], labels: false },
      text: 'A fast jet next to a surface tends to <b>stick to it</b>; this is the Coanda effect (try holding a spoon under a running tap). The jet hugs the halo plate and the ceiling, and as it travels it <b>drags still room air along</b> (orange dots). By the walls several times more air is moving than came out of the slit.',
      facts: [['0.071 m³/s', 'out of the slit'], ['~5×', 'air moved at the wall (est.)'], ['0.85 N', 'jet thrust']],
      why: 'This is how a small, enclosed fan can stir a whole room without a blast of air on your head.',
    },
    {
      title: '6 · The whole room circulates', view: 'room', scene: { particles: 'all', heatmap: true, grid: true },
      text: 'The jet runs along the ceiling, turns down at the walls, crosses the floor and rises in the middle. The coloured layer shows air speed at <b>1.1 m (seated head height)</b>. Green to yellow (0.2–0.8 m/s) is what the comfort standard ASHRAE 55 counts as a cooling breeze. White dots are the 25 test points.',
      facts: [['0.2–0.8', 'm/s comfort band'], ['25', 'test points'], ['3×3×2.7 m', 'test room']],
      why: 'A gentle, even breeze everywhere instead of a strong column in one spot.',
    },
    {
      title: 'All the parts', view: 'exploded', scene: { particles: 'none', explode: 1, labels: true },
      text: 'Pulled apart: <b>1</b> steel bracket and safety cable, <b>2</b> halo plate (Coanda surface), <b>3</b> ESP32 controller and 6 vane servos, <b>4</b> BLDC motor, <b>5</b> impeller, <b>6</b> plenum with guide vanes, <b>7</b> lower shell with the slit, <b>8</b> filter, grille and LED ring.',
      facts: [['600 × 130 mm', 'housing'], ['760 mm', 'halo plate'], ['~4.8 kg', 'mass'], ['3D printed', 'PETG / ASA']],
      why: 'Printed shells keep the prototype cheap and easy to repair; they would be moulded in production.',
    },
    {
      title: '7 · The brain and its five senses', view: 'unit', scene: { particles: 'inside', cutaway: true, highlight: ['electronics', 'motor'], labels: true },
      text: 'An <b>ESP32</b> microcontroller checks five sensors every 0.1 s: <b>temperature & humidity</b> (sets the speed), <b>mmWave radar</b> (finds people), <b>motor current</b> (blocked intake, stall), <b>vibration</b> (imbalance, loose mount) and <b>motor temperature</b> (overheating). It controls the motor, the 6 vanes and the LED ring, and talks to this app over Wi-Fi or Bluetooth.',
      facts: [['100 ms', 'decision loop'], ['Wi-Fi + BLE', 'connectivity'], ['LED ring', 'status light']],
      why: 'The same control program runs in this simulation and on the real ESP32.',
    },
    {
      title: '8 · Air that follows (or avoids) people', view: 'top', scene: { particles: 'all', heatmap: true },
      text: 'The radar sees where people are. In <b>Avoid</b> mode (default) the zone above a person is throttled, giving a <b>draft-free</b> spot, good for a sleeping baby or a patient. In <b>Focus</b> mode that zone is aimed down at them instead. Use the buttons, or drag the person in the Live room tab.',
      facts: [['60°', 'per zone'], ['−35…+40°', 'vane range']],
      why: 'A normal fan cannot do this: it blows the same everywhere.',
      tries: [
        ['Put a person under zone 1', () => sim('people', [{ x: 1.0, y: 0.05 }])],
        ['Avoid mode', () => cmd('steer', { v: 'avoid' })],
        ['Focus mode', () => cmd('steer', { v: 'focus' })],
        ['Two people', () => sim('people', [{ x: 1.0, y: 0.05 }, { x: -0.7, y: -0.9 }])],
      ],
    },
    {
      title: '9 · Safety that reacts by itself', view: 'unit', scene: { particles: 'all', labels: false },
      text: 'Try breaking it. <b>Clog the filter</b>: current rises, the fan first compensates, warns, then slows down and flags "intake blocked". <b>Unbalance the impeller</b>: vibration rises and it stops. <b>Loosen the mount</b>: it stops at once (the steel cable holds it). <b>Unplug a sensor</b>: it will not run blind and does a safe stop with an amber light. Watch the LED ring and the top-right panel.',
      facts: [['1.3×', 'current trip'], ['4.5 mm/s', 'vibration trip'], ['70 / 85 °C', 'derate / stop']],
      why: 'This is the "fault-based shutdown" that existing bladeless products do not describe.',
      tries: [
        ['Clog the filter', () => sim('filter', 0.9)],
        ['Unbalance impeller', () => sim('imbalance', 1)],
        ['Loosen the mount', () => sim('loose', true)],
        ['Unplug vibration sensor', () => sim('sensor', 'mpu')],
        ['✔ Fix everything & reset', async () => { await sim('clearInjections'); await cmd('reset'); await cmd('power', { on: true }); }],
      ],
    },
    {
      title: 'How it compares', view: 'room', scene: { particles: 'all', heatmap: true },
      text: 'A 5-star BLDC fan moves more air per watt; that is the known weak spot of every bladeless design, and we measure it honestly. AeroHalo wins on <b>safety</b>, <b>cleaning</b>, <b>even, draft-free comfort</b>, <b>zoning</b> and <b>self-protection</b>. Flip between the two below, or open the Compare tab for numbers.',
      facts: [['~43 W', 'AeroHalo (est.)'], ['28–35 W', '5-star BLDC'], ['Rs 20k', 'prototype cost']],
      why: 'The test plan measures both fans in the same room, on the same 25-point grid, with the same instruments.',
      tries: [
        ['Show normal fan', () => ctx.scene.set({ fanKind: 'reference' })],
        ['Show AeroHalo', () => ctx.scene.set({ fanKind: 'aerohalo' })],
        ['Open Compare tab', () => ctx.go('compare')],
      ],
      noSimNeeded: true,
    },
    {
      title: 'From simulation to the real thing', view: 'room', scene: { particles: 'all' },
      text: 'Everything you just saw is driven by the same control program that runs on the ESP32 in the prototype. When the hardware is ready, press the connection button (top-right) and choose <b>Cloud</b> (from anywhere), <b>Bluetooth</b> (no network) or <b>Local Wi-Fi</b>. The 3D view, dashboard and safety logic then show the real fan, with no other changes.',
      facts: [['1 click', 'sim → hardware'], ['any network', 'cloud relay'], ['any device', 'phone, laptop, tablet']],
      why: 'Build steps, wiring and parts are in the "Build hardware" tab.',
      tries: [['Choose connection', () => ctx.openConnect()], ['Build hardware guide', () => ctx.go('build')]],
      noSimNeeded: true,
    },
  ];
}

export class Story {
  constructor(ctx) {
    this.ctx = ctx;
    this.steps = storySteps(ctx);
    this.i = 0;
    this.playing = false;
    $('#storyPrev').onclick = () => this.go(this.i - 1);
    $('#storyNext').onclick = () => this.go(this.i + 1);
    $('#storyPlay').onclick = () => this.togglePlay();
    const dots = $('#storyDots');
    this.steps.forEach((_, k) => dots.append(h('i', { title: this.steps[k].title, onclick: () => this.go(k) })));
  }

  togglePlay() {
    this.playing = !this.playing;
    $('#storyPlay').textContent = this.playing ? '❚❚ Pause' : '▶ Play';
    clearInterval(this.timer);
    if (this.playing) this.timer = setInterval(() => this.go(this.i + 1 >= this.steps.length ? 0 : this.i + 1), 14000);
  }

  activate() { this.go(this.i, true); }

  go(k) {
    k = Math.max(0, Math.min(this.steps.length - 1, k));
    this.i = k;
    const s = this.steps[k];
    $('#storyNo').textContent = `Step ${k + 1} of ${this.steps.length}`;
    $('#storyTitle').textContent = s.title;
    $('#storyText').innerHTML = s.text;
    $('#storyFacts').replaceChildren(...(s.facts || []).map(([v, l]) => h('div.fact', h('b', v), h('span', l))));
    $('#storyWhy').innerHTML = `<b>Why it matters:</b> ${s.why}`;
    const tr = $('#storyTry');
    tr.replaceChildren();
    if (s.tries?.length) {
      const allowed = s.noSimNeeded || this.ctx.link.isSim;
      tr.append(h('div', { style: { width: '100%', fontWeight: 700, color: 'var(--accent)', fontSize: '.8rem' } }, allowed ? 'TRY IT' : 'TRY IT (simulation only, real hardware is connected)'));
      for (const [label, fn] of s.tries) tr.append(h('button.btn', { disabled: !allowed, onclick: () => Promise.resolve(fn()).catch((e) => console.warn(e)) }, label));
    }
    [...$('#storyDots').children].forEach((d, j) => d.classList.toggle('on', j === k));
    $('#storyPrev').disabled = k === 0;
    $('#storyNext').disabled = k === this.steps.length - 1;
    this.ctx.scene.set({ ...BASE, ...s.scene, peopleEditable: false });
    this.ctx.scene.view(s.view);
    if (s.setup) s.setup();
  }
}
