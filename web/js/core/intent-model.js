/**
 * AeroHalo assistant intent model (trained by training/train-assistant.mjs).
 *
 *   text -> normalise -> hashed features (word 1-2 grams + char 3-4 grams)
 *        -> TF-IDF + L2 norm -> softmax regression -> intent + confidence
 *
 * Pure JS, ~150 KB of weights: runs on the free Render server AND offline in
 * the browser, where the 3 GB LLM cannot. Featurisation here is the exact code
 * used during training, so there is no train/serve skew.
 */
export const DIM = 4096;

export function normalize(s) {
  return String(s).toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9.%\s]/g, ' ')
    .replace(/\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export const DEFAULT_FEAT = { wordW: 1.5, bigramW: 1.2, charW: 0.35 };

/** Sparse term counts: Map(bucket -> count). */
export function hashedCounts(text, feat = DEFAULT_FEAT) {
  const words = normalize(text).split(' ').filter(Boolean);
  const m = new Map();
  const add = (f, w = 1) => { const b = fnv1a(f) % DIM; m.set(b, (m.get(b) || 0) + w); };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    add('w:' + w, feat.wordW);
    if (i + 1 < words.length) add('b:' + w + '_' + words[i + 1], feat.bigramW);
    const p = `<${w}>`;
    for (let n = 3; n <= 4; n++) for (let k = 0; k + n <= p.length; k++) add('c:' + p.slice(k, k + n), feat.charW);
  }
  return m;
}

/** TF-IDF + L2 normalised sparse vector: { idx:Int32Array, val:Float32Array } */
export function vectorize(text, idf, feat = DEFAULT_FEAT) {
  const m = hashedCounts(text, feat);
  const idx = new Int32Array(m.size), val = new Float32Array(m.size);
  let k = 0, norm = 0;
  for (const [b, c] of m) { const v = (1 + Math.log(c)) * (idf ? idf[b] : 1); idx[k] = b; val[k] = v; norm += v * v; k++; }
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < val.length; i++) val[i] /= norm;
  return { idx, val };
}

export function softmax(z) {
  const mx = Math.max(...z);
  const e = z.map((v) => Math.exp(v - mx));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

/* ---------- serialised model (int8-quantised weights, base64) ---------- */
function b64ToBytes(b64) {
  if (typeof atob === 'function') { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

export class IntentModel {
  constructor(data) {
    this.labels = data.labels;
    this.meta = data.meta;
    this.idf = new Float32Array(data.idf);
    const q = new Int8Array(b64ToBytes(data.weights).buffer);
    const K = this.labels.length;
    this.W = new Float32Array(K * DIM);
    for (let k = 0; k < K; k++) for (let j = 0; j < DIM; j++) this.W[k * DIM + j] = q[k * DIM + j] * data.scales[k];
    this.b = Float32Array.from(data.bias);
    this.feat = data.meta?.feat || DEFAULT_FEAT;
  }

  /** @returns {{intent:string, confidence:number, top:[string,number][]}} */
  predict(text) {
    const { idx, val } = vectorize(text, this.idf, this.feat);
    const K = this.labels.length;
    const z = new Array(K);
    for (let k = 0; k < K; k++) {
      let s = this.b[k];
      const off = k * DIM;
      for (let i = 0; i < idx.length; i++) s += this.W[off + idx[i]] * val[i];
      z[k] = s;
    }
    const p = softmax(z);
    const order = p.map((v, i) => [this.labels[i], v]).sort((a, b) => b[1] - a[1]);
    return { intent: order[0][0], confidence: order[0][1], top: order.slice(0, 3) };
  }
}

/** Pack trained float weights for shipping. */
export function packModel(labels, W, b, idf, meta) {
  const K = labels.length;
  const q = new Int8Array(K * DIM);
  const scales = [];
  for (let k = 0; k < K; k++) {
    let mx = 0;
    for (let j = 0; j < DIM; j++) mx = Math.max(mx, Math.abs(W[k * DIM + j]));
    const sc = mx / 127 || 1;
    scales.push(+sc.toPrecision(6));
    for (let j = 0; j < DIM; j++) q[k * DIM + j] = Math.round(W[k * DIM + j] / sc);
  }
  return {
    labels, meta, scales, bias: Array.from(b, (v) => +v.toFixed(5)),
    idf: Array.from(idf, (v) => +v.toFixed(3)),
    weights: Buffer.from(q.buffer).toString('base64'),
  };
}
