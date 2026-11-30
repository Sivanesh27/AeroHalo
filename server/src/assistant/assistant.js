/**
 * AeroHalo assistant.
 *  1. If LLM_API_URL is set (e.g. Mistral API https://api.mistral.ai/v1, or a
 *     local llama.cpp server running llm/LLM.gguf), questions that need prose
 *     go to the LLM, through a rate-limited queue (rate-limiter.js) so free
 *     tiers (~1 request/s) are never exceeded.
 *  2. The TRAINED intent model (training/train-assistant.mjs) + knowledge base
 *     + live telemetry answers everything else, and is the instant fallback
 *     when the LLM is busy, rate-limited, over budget, slow or down.
 */
import { systemPrompt } from '../../../web/js/core/knowledge-base.js';
import { answerQuestion, classify, modelInfo } from '../../../web/js/core/assistant-engine.js';
import { normalize } from '../../../web/js/core/intent-model.js';
import { RequestQueue, SlidingWindow, DailyBudget, TtlCache, QueueBusyError } from './rate-limiter.js';

/** Intents the trained model answers better (and for free): never sent to the LLM. */
const LOCAL_ONLY = new Set(['greeting', 'thanks', 'out_of_scope', 'live_status']);

class RateLimitedError extends Error {
  constructor(retryMs) { super(`LLM rate-limited (retry in ${retryMs} ms)`); this.retryMs = retryMs; }
}

export class Assistant {
  constructor(cfg, log = console.log) {
    this.cfg = cfg;
    this.log = log;
    this.queue = new RequestQueue({ ratePerSec: cfg.llmRps, maxQueue: cfg.llmMaxQueue, maxWaitMs: cfg.llmMaxWaitMs });
    this.perClient = new SlidingWindow({ limit: cfg.llmPerClientPerMin, windowMs: 60000 });
    this.budget = new DailyBudget(cfg.llmDailyLimit);
    this.cache = new TtlCache({ max: 300, ttlMs: 6 * 3600 * 1000 });
    this.stats = { llm: 0, cached: 0, local: 0, fallbacks: {} };
    this.lastError = null;   // shown on /api/assistant/status to diagnose key/model problems (never contains the key)
  }

  get mode() { return this.cfg.llmUrl ? 'llm' : 'trained-model'; }
  get model() { return modelInfo(); }

  info() {
    return {
      mode: this.mode,
      ...(this.cfg.llmUrl ? {
        llmHost: this.cfg.llmUrl.replace(/^https?:\/\//, '').split('/')[0], llmModel: this.cfg.llmModel, keySet: !!this.cfg.llmKey,
        queue: this.queue.info(), budget: this.budget.info(), cacheSize: this.cache.size, lastError: this.lastError,
      } : {}),
      stats: this.stats,
    };
  }

  /**
   * Mistral-instruct GGUF templates accept no system role and need strict
   * user/assistant alternation, so grounding is folded into the first user
   * turn. This format also works with the hosted Mistral API.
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

  local(question, telemetry, reason) {
    this.stats.local++;
    if (reason) this.stats.fallbacks[reason] = (this.stats.fallbacks[reason] || 0) + 1;
    return { ...answerQuestion(question, telemetry), ...(reason ? { fallback: reason } : {}) };
  }

  /** @param {{question:string, history?:any[], telemetry?:object, clientId?:string}} req */
  async ask({ question, history, telemetry, clientId = 'anon' }) {
    question = String(question || '').slice(0, 1000).trim();
    if (!question) return { answer: 'Ask me anything about AeroHalo.', source: 'trained-model' };
    if (!this.cfg.llmUrl) return this.local(question, telemetry);

    // Route with the trained classifier: chit-chat, off-topic and live status stay local.
    const route = classify(question);
    if (LOCAL_ONLY.has(route.intent) && route.confidence > 0.5) return this.local(question, telemetry);

    const noHistory = !Array.isArray(history) || history.length === 0;
    const key = normalize(question);
    if (noHistory) {
      const hit = this.cache.get(key);
      if (hit) { this.stats.cached++; return { answer: hit, source: 'llm', cached: true, intent: route.intent }; }
    }
    if (!this.perClient.allow(clientId)) return this.local(question, telemetry, 'per-user limit');
    if (!this.budget.take()) return this.local(question, telemetry, 'daily LLM budget used');

    const messages = this.buildMessages(question, history, telemetry);
    try {
      let answer;
      try {
        answer = await this.queue.schedule(() => this.callLlm(messages));
      } catch (e) {
        if (!(e instanceof RateLimitedError) || e.retryMs > this.cfg.llmMaxWaitMs) throw e;
        answer = await this.queue.schedule(() => this.callLlm(messages));   // one retry after the pause
      }
      if (!answer) throw new Error('empty LLM reply');
      this.stats.llm++;
      if (noHistory) this.cache.set(key, answer);
      return { answer, source: 'llm', intent: route.intent };
    } catch (e) {
      const reason = e instanceof QueueBusyError ? 'LLM busy' : e instanceof RateLimitedError ? 'LLM rate-limited' : 'LLM error';
      this.log(`[assistant] ${reason}: ${e.message} -> trained model`);
      this.lastError = { reason, message: String(e.message).slice(0, 300), at: new Date().toISOString() };
      return this.local(question, telemetry, reason);
    }
  }

  async callLlm(messages) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.cfg.llmTimeoutMs);
    try {
      const res = await fetch(`${this.cfg.llmUrl}/chat/completions`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'content-type': 'application/json', ...(this.cfg.llmKey ? { authorization: `Bearer ${this.cfg.llmKey}` } : {}) },
        body: JSON.stringify({ model: this.cfg.llmModel, messages, temperature: 0.3, max_tokens: this.cfg.llmMaxTokens }),
      });
      if (res.status === 429) {
        const ra = Number(res.headers.get('retry-after'));
        const retryMs = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 2000;
        this.queue.pause(retryMs);
        throw new RateLimitedError(retryMs);
      }
      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
        const hint = res.status === 401 ? ' (API key wrong or not active yet)' : res.status === 404 ? ' (check LLM_API_URL)'
          : res.status === 400 || res.status === 422 ? ' (check LLM_MODEL name)' : '';
        throw new Error(`LLM HTTP ${res.status}${hint}: ${detail}`);
      }
      const j = await res.json();
      return (j.choices?.[0]?.message?.content || '').trim();
    } finally { clearTimeout(timer); }
  }
}
