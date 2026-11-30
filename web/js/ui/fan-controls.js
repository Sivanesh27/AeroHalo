/** Fan control panel (used in Live room and Dashboard). Sends protocol commands. */
import { h, seg, toast } from './dom.js';

export class FanControls {
  constructor(link, { compact = false } = {}) {
    this.link = link;
    const cmd = (c, a) => link.command(c, a).catch((e) => toast(e.message, 'warn'));

    this.power = h('input', { type: 'checkbox', onchange: (e) => cmd('power', { on: e.target.checked }).then(() => {}, () => {}) });
    this.powerLbl = h('b', 'Off');
    this.mode = seg([['auto', 'Auto'], ['manual', 'Manual'], ['eco', 'Eco'], ['sleep', 'Sleep']], 'auto', (v) => cmd('mode', { v }));
    this.speedVal = h('span', '60 %');
    this.speed = h('input', { type: 'range', min: 0, max: 100, step: 1, value: 60 });
    this.speed.addEventListener('input', () => { this.speedVal.textContent = this.speed.value + ' %'; this.touching = Date.now(); });
    this.speed.addEventListener('change', () => cmd('speed', { v: +this.speed.value }));
    this.steer = seg([['avoid', 'Avoid people'], ['focus', 'Focus on people'], ['off', 'Off']], 'avoid', (v) => cmd('steer', { v }));
    this.speedHint = h('small.muted', '');

    this.el = h('div',
      h('div.ctrl-row', h('div.lbl', 'Power'),
        h('div.row', h('label.toggle', this.power, h('span')), this.powerLbl)),
      h('div.ctrl-row', h('div.lbl', 'Mode'), this.mode,
        h('small.muted', 'Auto = speed follows room temperature & humidity. Eco caps at 45 %. Sleep = quiet 35 %.')),
      h('div.ctrl-row', h('div.lbl', h('span', 'Speed'), this.speedVal), this.speed, this.speedHint),
      h('div.ctrl-row', h('div.lbl', 'Zone steering (person under a zone)'), this.steer),
      compact ? null : h('div.row',
        h('button.btn.warn', { onclick: () => cmd('reset').then(() => toast('Faults cleared')) }, '↺ Reset faults'),
        h('button.btn', { onclick: () => cmd('identify') }, '✦ Identify (flash LEDs)'),
        h('button.btn', { onclick: () => cmd('calibrate').then(() => toast('Mount baseline captured')) }, '⌖ Calibrate mount')),
      compact ? h('div.row', h('button.btn.warn', { onclick: () => cmd('reset').then(() => toast('Faults cleared')) }, '↺ Reset faults')) : null,
    );
  }

  update(t) {
    this.power.checked = !!t.power;
    this.powerLbl.textContent = t.power ? 'On' : 'Off';
    this.mode.set(t.mode);
    this.steer.set(t.steer);
    if (!this.touching || Date.now() - this.touching > 1500) {
      this.speed.value = t.speedSet ?? 0;
      this.speedVal.textContent = `${t.speedSet ?? 0} %`;
    }
    this.speedHint.textContent = t.mode === 'manual' ? '75 % = 1500 rpm design point.' : `Set automatically (${t.mode}). Moving the slider switches to Manual.`;
  }
}
