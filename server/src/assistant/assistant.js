/**
 * AeroHalo assistant.
 *  1. If LLM_API_URL is set, ask that OpenAI-compatible endpoint. The project
 *     ships llm/LLM.gguf (Mistral-7B-Instruct v0.2, Q2_K); serve it with
 *     llama.cpp: `llama-server -m llm/LLM.gguf --port 8081` (see llm/README.md).
 *  2. Otherwise (or if the LLM fails) use the TRAINED intent model
 *     (training/train-assistant.mjs) + knowledge base + live telemetry. It is
 *     ~180 KB, so the hosted site always has a working assistant on 512 MB.
 */
import { systemPrompt } from '../../../web/js/core/knowledge-base.js';
import { answerQuestion, modelInfo } from '../../../web/js/core/assistant-engine.js';

export class Assistant {
  constructor(cfg, log = console.log) {
    this.cfg = cfg;
    this.log = log;
    this.llmHealthy = null;
  }

  get mode() { return this.cfg.llmUrl ? 'llm' : 'trained-model'; }
  get model() { return modelInfo(); }

  /**
   * Mistral's chat template only accepts alternating user/assistant turns and
   * no system role, so the grounding text is folded into the first user turn.
   */
  buildMessages(question, history, telemetry) {
    const sys = systemPrompt(telemetry, question);
    const turns = [];
    for (const h of (Array.isArray(history) ? history : []).slice(-6)) {
      const role = h.role === 'assistant' ? 'assistant' : 'user';
      const content = String(h.content || '').slice(0, 1500);
      if (!content) continue;
      if (turns.length && turns[turns.length - 1].role === role) turns[turns.length - 1].content += '\n' + content;
      else turns.push({ role, content });
    }
    while (turns.length && turns[0].role !== 'user') turns.shift();
    if (turns.length && turns[turns.length - 1].role === 'user') turns.pop();
    turns.push({ role: 'user', content: question });
    turns[0] = { role: 'user', content: `${sys}\n\nQuestion: ${turns[0].content}` };
    return turns;
  }

  async ask({ question, history, telemetry }) {
    question = String(question || '').slice(0, 1000).trim();
    if (!question) return { answer: 'Ask me anything about AeroHalo.', source: 'trained-model' };
    if (this.cfg.llmUrl) {
      try {
        const answer = await this.callLlm(this.buildMessages(question, history, telemetry));
        this.llmHealthy = true;
        if (answer) return { answer, source: 'llm' };
      } catch (e) {
        this.llmHealthy = false;
        this.log('[assistant] LLM failed, using the trained model:', e.message);
      }
    }
    return answerQuestion(question, telemetry);
  }

  async callLlm(messages) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.cfg.llmTimeoutMs);
    try {
      const res = await fetch(`${this.cfg.llmUrl}/chat/completions`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'content-type': 'application/json', ...(this.cfg.llmKey ? { authorization: `Bearer ${this.cfg.llmKey}` } : {}) },
        body: JSON.stringify({ model: this.cfg.llmModel, messages, temperature: 0.3, max_tokens: 350 }),
      });
      if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
      const j = await res.json();
      return (j.choices?.[0]?.message?.content || '').trim();
    } finally { clearTimeout(timer); }
  }
}
