/** Assistant chat: server LLM -> server knowledge base -> offline knowledge base. */
import { h, $ } from './dom.js';
import { answerQuestion } from '../core/assistant-engine.js';
import { serverUrl } from '../config.js';

const SUGGEST = [
  'How does AeroHalo work?', 'Why is it safer than a normal fan?', 'What is the Coanda effect?',
  'Why did the fan slow down?', 'How much power does it use?', 'How do I connect my hardware?',
  'What parts do I need to build it?', 'How will you test it?',
];

export class Assistant {
  constructor(link) {
    this.link = link;
    this.history = [];
    this.log = $('#chatLog');
    $('#chatSuggest').append(...SUGGEST.map((q) => h('button.chip', { onclick: () => this.ask(q) }, q)));
    $('#chatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = $('#chatInput').value.trim();
      if (q) { $('#chatInput').value = ''; this.ask(q); }
    });
    this.add('bot', 'Hi! I am the AeroHalo assistant. Ask me how the fan works, what it is doing right now, or how to build and connect the hardware.', 'ready');
    this.checkMode();
  }

  async checkMode() {
    const badge = $('#aiMode');
    try {
      const r = await fetch(serverUrl() + '/api/config', { signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      badge.textContent = j.assistant === 'llm' ? 'Mistral LLM + trained model' : `Trained model · ${Math.round((j.model?.testAccuracy || 0) * 100)} % test accuracy`;
      badge.className = 'badge ' + (j.assistant === 'llm' ? 'llm' : '');
    } catch { badge.textContent = 'Trained model (offline)'; }
  }

  add(role, text, src) {
    const html = text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    const el = h('div.msg.' + role, { html });
    if (src) el.append(h('span.src', src));
    this.log.append(el);
    this.log.scrollTop = this.log.scrollHeight;
    return el;
  }

  async ask(q) {
    this.add('user', q);
    const wait = this.add('bot', 'Thinking');
    wait.classList.add('typing');
    const telemetry = this.link.last;
    let answer, src;
    try {
      const r = await fetch(serverUrl() + '/api/assistant', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: q, history: this.history.slice(-6), telemetry }),
        signal: AbortSignal.timeout(100000),
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      answer = j.answer;
      src = j.source === 'llm' ? `answered by the Mistral LLM${j.cached ? ' (cached)' : ''}`
        : `trained model · topic "${j.intent}" · ${Math.round(j.confidence * 100)} % confident${j.fallback ? ` · ${j.fallback}, so answered instantly` : ''}`;
    } catch {
      const r = answerQuestion(q, telemetry);   // same trained model, running in this browser
      answer = r.answer; src = `trained model in your browser (server unreachable) · topic "${r.intent}"`;
    }
    wait.remove();
    this.add('bot', answer, src);
    this.history.push({ role: 'user', content: q }, { role: 'assistant', content: answer });
  }
}
