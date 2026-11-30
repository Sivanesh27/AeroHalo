/**
 * Rate limiting for the external LLM (e.g. Mistral free tier, ~1 request/s).
 *
 *  - RequestQueue: global FIFO queue that releases at most `ratePerSec` calls
 *    per second. If the expected wait is too long or the queue is full, the
 *    caller is told immediately so the trained model can answer instead.
 *    `pause(ms)` honours a provider's Retry-After after a 429.
 *  - SlidingWindow: per-client limit (requests per minute, keyed by IP).
 *  - DailyBudget: hard cap on LLM calls per UTC day, to protect free quotas.
 *  - TtlCache: small LRU cache so repeated questions do not spend quota.
 */

export class QueueBusyError extends Error {
  constructor(msg) { super(msg); this.name = 'QueueBusyError'; }
}

export class RequestQueue {
  constructor({ ratePerSec = 1, maxQueue = 20, maxWaitMs = 8000, margin = 1.1 } = {}) {
    // margin: space calls 10 % wider than the limit so network jitter never trips the provider
    this.interval = (1000 / Math.max(0.01, ratePerSec)) * margin;
    this.maxQueue = maxQueue;
    this.maxWaitMs = maxWaitMs;
    this.queue = [];
    this.nextSlot = 0;          // earliest time the next call may start
    this.timer = null;
    this.stats = { sent: 0, rejected: 0, paused: 0 };
  }

  /** Expected wait (ms) for a request joining the queue now. */
  expectedWait() {
    const now = Date.now();
    return Math.max(0, this.nextSlot - now) + this.queue.length * this.interval;
  }

  /** Schedule fn(); rejects with QueueBusyError if it would wait too long. */
  schedule(fn) {
    if (this.queue.length >= this.maxQueue || this.expectedWait() > this.maxWaitMs) {
      this.stats.rejected++;
      return Promise.reject(new QueueBusyError(`LLM busy (wait ~${Math.round(this.expectedWait() / 1000)} s)`));
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ fn, resolve, reject });
      this.pump();
    });
  }

  pump() {
    if (this.timer || !this.queue.length) return;
    const wait = Math.max(0, this.nextSlot - Date.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      const job = this.queue.shift();
      if (!job) return;
      this.nextSlot = Date.now() + this.interval;
      this.stats.sent++;
      Promise.resolve().then(job.fn).then(job.resolve, job.reject);
      this.pump();
    }, wait);
  }

  /** Stop releasing calls for `ms` (provider said 429 / Retry-After). */
  pause(ms) {
    this.stats.paused++;
    this.nextSlot = Math.max(this.nextSlot, Date.now() + ms);
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.pump();
  }

  info() {
    return { ratePerSec: +(1100 / this.interval).toFixed(2), queued: this.queue.length, expectedWaitMs: Math.round(this.expectedWait()), ...this.stats };
  }
}

export class SlidingWindow {
  constructor({ limit = 12, windowMs = 60000 } = {}) {
    this.limit = limit; this.windowMs = windowMs;
    this.hits = new Map();   // key -> timestamps
  }
  allow(key) {
    const now = Date.now();
    const arr = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (arr.length >= this.limit) { this.hits.set(key, arr); return false; }
    arr.push(now);
    this.hits.set(key, arr);
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (!v.length || now - v[v.length - 1] > this.windowMs) this.hits.delete(k);
    return true;
  }
}

export class DailyBudget {
  constructor(limit = 500) { this.limit = limit; this.day = ''; this.used = 0; }
  take() {
    const d = new Date().toISOString().slice(0, 10);
    if (d !== this.day) { this.day = d; this.used = 0; }
    if (this.limit > 0 && this.used >= this.limit) return false;
    this.used++;
    return true;
  }
  info() { return { limit: this.limit, usedToday: this.used }; }
}

export class TtlCache {
  constructor({ max = 200, ttlMs = 3600000 } = {}) { this.max = max; this.ttl = ttlMs; this.map = new Map(); }
  get(k) {
    const e = this.map.get(k);
    if (!e) return undefined;
    if (Date.now() > e.exp) { this.map.delete(k); return undefined; }
    this.map.delete(k); this.map.set(k, e);   // LRU refresh
    return e.v;
  }
  set(k, v) {
    this.map.delete(k);
    this.map.set(k, { v, exp: Date.now() + this.ttl });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
  get size() { return this.map.size; }
}
