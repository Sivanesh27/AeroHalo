#!/usr/bin/env node
/**
 * Trains the AeroHalo assistant intent model.
 *   npm run train            (full: cross-validated hyper-parameter search + final model)
 *   npm run train -- --quick (skip the search, use the stored best parameters)
 *
 * Pipeline
 *  1. Seeds (intents.js + seeds-extra.js + test set B) are augmented:
 *     synonyms, prefixes/suffixes, typos, word drops.
 *  2. Knowledge-base sentences are added as weak labels (domain vocabulary).
 *  3. Hyper-parameters (L2, char-gram weight) are chosen by 3-fold GROUPED
 *     cross-validation on the training seeds only (a seed and all its
 *     augmentations always fall in the same fold, so there is no leakage).
 *  4. The final model is trained on everything, int8-quantised, reloaded and
 *     evaluated on held-out set A (development) and set C (fresh, untouched).
 *  5. Writes web/js/core/assistant-model.js and training/assistant/REPORT.md.
 * Deterministic (fixed seed).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INTENTS, SYNONYMS, PREFIXES, SUFFIXES } from './assistant/intents.js';
import { MORE } from './assistant/seeds-extra.js';
import { TEST, TEST_B, TEST_C } from './assistant/test-set.js';
import { KNOWLEDGE } from '../web/js/core/knowledge-base.js';
import { DIM, DEFAULT_FEAT, hashedCounts, vectorize, softmax, packModel, IntentModel, normalize } from '../web/js/core/intent-model.js';
import { resolveIntent } from '../web/js/core/intent-resolver.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUICK = process.argv.includes('--quick');
const AUG_PER_SEED = 12, EPOCHS = 30, LR0 = 0.5;
const GRID = [
  { L2: 2e-5, charW: 0.35 }, { L2: 1e-4, charW: 0.35 }, { L2: 4e-4, charW: 0.35 },
  { L2: 1e-4, charW: 0.6 }, { L2: 4e-4, charW: 0.6 }, { L2: 1e-4, charW: 0.15 },
];
const STORED_BEST = { L2: 1e-4, charW: 0.35 };

/* ---------- deterministic RNG ---------- */
let seed = 20261130;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rand() * a.length)];

/* ---------- augmentation ---------- */
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function synonymSwap(s) {
  for (const group of SYNONYMS) for (const w of group) {
    const re = new RegExp(`\\b${esc(w)}\\b`);
    if (re.test(s) && rand() < 0.5) return s.replace(re, pick(group));
  }
  return s;
}
function typo(s) {
  const words = s.split(' ');
  const i = Math.floor(rand() * words.length), w = words[i];
  if (w.length > 4) {
    const k = 1 + Math.floor(rand() * (w.length - 2));
    words[i] = rand() < 0.5 ? w.slice(0, k) + w.slice(k + 1) : w.slice(0, k) + w[k + 1] + w[k] + w.slice(k + 2);
  }
  return words.join(' ');
}
function dropWord(s) {
  const words = s.split(' ');
  if (words.length < 4) return s;
  words.splice(Math.floor(rand() * words.length), 1);
  return words.join(' ');
}
const augment = (s) => {
  let t = s;
  if (rand() < 0.6) t = synonymSwap(t);
  if (rand() < 0.3) t = dropWord(t);
  if (rand() < 0.25) t = typo(t);
  return (pick(PREFIXES) + t + pick(SUFFIXES)).trim();
};

/* ---------- seeds ---------- */
const labels = Object.keys(INTENTS);
const L = new Map(labels.map((l, i) => [l, i]));
const heldOut = new Set([...TEST, ...TEST_C].map(([q]) => normalize(q)));
const seeds = []; // { text, label, group }
const addSeed = (text, label) => {
  if (!L.has(label)) throw new Error('unknown intent ' + label);
  if (heldOut.has(normalize(text))) throw new Error(`Leak: "${text}" is also a held-out test question`);
  seeds.push({ text, label, group: seeds.length });
};
for (const [label, list] of Object.entries(INTENTS)) for (const t of list) addSeed(t, label);
for (const [label, list] of Object.entries(MORE)) for (const t of list) addSeed(t, label);
for (const [t, label] of TEST_B) addSeed(t, label);   // set B was looked at, so it becomes training data

const kbExamples = [];
for (const e of KNOWLEDGE) {
  if (!L.has(e.id) || ['greeting', 'thanks', 'out_of_scope', 'live_status'].includes(e.id)) continue;
  const bits = [e.title, ...e.a.split(/(?<=[.;:])\s+|\(\d\)\s*/), ...e.k.map((k) => `${k} ${e.title}`)];
  for (const b of bits) { const t = b.trim(); if (t && !heldOut.has(normalize(t))) kbExamples.push({ text: t, label: e.id, group: -1 }); }
}

function expand(seedList) {
  const out = [];
  for (const s of seedList) {
    out.push(s);
    const seen = new Set([normalize(s.text)]);
    for (let k = 0; k < AUG_PER_SEED * 3 && seen.size <= AUG_PER_SEED; k++) {
      const a = augment(s.text), n = normalize(a);
      if (!seen.has(n) && !heldOut.has(n)) { seen.add(n); out.push({ text: a, label: s.label, group: s.group }); }
    }
  }
  return out;
}

/* ---------- training ---------- */
function fit(examples, { L2, charW }, epochs = EPOCHS) {
  const feat = { ...DEFAULT_FEAT, charW };
  const df = new Float32Array(DIM);
  for (const ex of examples) for (const b of hashedCounts(ex.text, feat).keys()) df[b]++;
  const idf = Float32Array.from(df, (d) => Math.log((1 + examples.length) / (1 + d)) + 1);
  const X = examples.map((ex) => vectorize(ex.text, idf, feat));
  const Y = examples.map((ex) => L.get(ex.label));
  const K = labels.length, W = new Float32Array(K * DIM), bias = new Float32Array(K);
  const order = X.map((_, i) => i);
  for (let ep = 0; ep < epochs; ep++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const lr = LR0 / (1 + ep * 0.15);
    for (const n of order) {
      const x = X[n], y = Y[n], z = new Array(K);
      for (let k = 0; k < K; k++) { let s = bias[k]; const o = k * DIM; for (let i = 0; i < x.idx.length; i++) s += W[o + x.idx[i]] * x.val[i]; z[k] = s; }
      const p = softmax(z);
      for (let k = 0; k < K; k++) {
        const g = p[k] - (k === y ? 1 : 0), o = k * DIM;
        for (let i = 0; i < x.idx.length; i++) { const j = o + x.idx[i]; W[j] -= lr * (g * x.val[i] + L2 * W[j]); }
        bias[k] -= lr * g * 0.5;
      }
    }
  }
  return { W, bias, idf, feat };
}

const toModel = (m, meta) => new IntentModel(packModel(labels, m.W, m.bias, m.idf, { ...meta, feat: m.feat }));
function evaluate(model, pairs, endToEnd = false) {
  let ok = 0; const errors = []; const per = {};
  for (const [q, want] of pairs) {
    const pred = model.predict(q);
    const got = endToEnd ? resolveIntent(q, pred).intent : pred.intent;
    (per[want] ||= { n: 0, ok: 0 }).n++;
    if (got === want) { ok++; per[want].ok++; } else errors.push({ q, want, got, conf: pred.confidence });
  }
  return { acc: ok / pairs.length, errors, per };
}

/* ---------- 1. grouped cross-validation for hyper-parameters ---------- */
let best = STORED_BEST, cvTable = [];
if (!QUICK) {
  console.log(`Cross-validating ${GRID.length} settings (3-fold, grouped by seed)...`);
  const folds = 3;
  const foldOf = (g) => g % folds;
  for (const hp of GRID) {
    let acc = 0;
    for (let f = 0; f < folds; f++) {
      const trainSeeds = seeds.filter((s) => foldOf(s.group) !== f);
      const valSeeds = seeds.filter((s) => foldOf(s.group) === f);
      const m = toModel(fit([...expand(trainSeeds), ...kbExamples], hp, 20), {});
      acc += evaluate(m, valSeeds.map((s) => [s.text, s.label])).acc;
    }
    acc /= folds;
    cvTable.push({ ...hp, acc });
    console.log(`  L2=${hp.L2.toExponential(0)} charW=${hp.charW}  CV accuracy ${(acc * 100).toFixed(1)} %`);
  }
  best = cvTable.reduce((a, b) => (b.acc > a.acc ? b : a));
  console.log(`Best: L2=${best.L2} charW=${best.charW}`);
}

/* ---------- 2. final model on all training data ---------- */
const all = [...expand(seeds), ...kbExamples];
console.log(`\nTraining final model on ${all.length} examples (${seeds.length} seeds, ${kbExamples.length} KB sentences, ${labels.length} intents)`);
const final = fit(all, best);
const meta = {
  trainedAt: new Date().toISOString().slice(0, 10), examples: all.length, seeds: seeds.length, intents: labels.length,
  dim: DIM, L2: best.L2,
};
const packed = packModel(labels, final.W, final.bias, final.idf, { ...meta, feat: final.feat });
const model = new IntentModel(packed);   // evaluate exactly what ships (quantised)

const trainEval = evaluate(model, all.map((e) => [e.text, e.label]));
const evA = evaluate(model, TEST), evC = evaluate(model, TEST_C);
const evA2 = evaluate(model, TEST, true), evC2 = evaluate(model, TEST_C, true);
Object.assign(packed.meta, {
  trainAccuracy: +trainEval.acc.toFixed(4),
  devAccuracy: +evA.acc.toFixed(4), devSize: TEST.length,
  testAccuracy: +evC.acc.toFixed(4), testSize: TEST_C.length,
  testAccuracyEndToEnd: +evC2.acc.toFixed(4),
});

const pct = (x) => (x * 100).toFixed(1) + ' %';
console.log(`\nTrain accuracy                 ${pct(trainEval.acc)}`);
console.log(`Set A (dev, ${TEST.length} q)            model ${pct(evA.acc)}   with keyword fallback ${pct(evA2.acc)}`);
console.log(`Set C (fresh test, ${TEST_C.length} q)     model ${pct(evC.acc)}   with keyword fallback ${pct(evC2.acc)}`);
for (const e of evC2.errors) console.log(`  miss C: "${e.q}" -> ${e.got} (${(e.conf * 100).toFixed(0)} %), expected ${e.want}`);

/* ---------- 3. write artefacts ---------- */
const out = path.join(root, 'web', 'js', 'core', 'assistant-model.js');
fs.writeFileSync(out, `// GENERATED by training/train-assistant.mjs - do not edit by hand. Retrain with: npm run train\n` +
  `export default ${JSON.stringify(packed)};\n`);
const kb = (fs.statSync(out).size / 1024).toFixed(0);
console.log(`\nWrote ${path.relative(root, out)} (${kb} KB)`);

const rows = labels.map((l) => {
  const a = evA2.per[l] || { n: 0, ok: 0 }, c = evC2.per[l] || { n: 0, ok: 0 };
  return `| ${l} | ${(INTENTS[l].length + (MORE[l]?.length || 0))} | ${a.ok}/${a.n} | ${c.ok}/${c.n} |`;
}).join('\n');
const report = `# Assistant intent model: training report

Generated by \`npm run train\` on ${meta.trainedAt}. Deterministic (fixed random seed).

## Model

| | |
|---|---|
| Task | classify a question into one of ${labels.length} AeroHalo topics, then answer from the knowledge base and live telemetry |
| Features | hashed (${DIM} buckets) word unigrams + bigrams + character 3-4 grams, TF-IDF, L2-normalised |
| Classifier | multinomial logistic (softmax) regression, SGD, L2 = ${best.L2}, ${EPOCHS} epochs |
| Shipped as | int8-quantised weights, ${kb} KB JS module; runs in the browser and on the free Render server |
| Training data | ${all.length} examples: ${seeds.length} hand-written seed questions × augmentation (synonyms, prefixes, typos, word drops) + ${kbExamples.length} knowledge-base sentences as weak labels |

## Results

| Set | Size | Model only | Model + keyword fallback (what users get) |
|---|---|---|---|
| Training | ${all.length} | ${pct(trainEval.acc)} | – |
| A: development (looked at while improving the data) | ${TEST.length} | ${pct(evA.acc)} | ${pct(evA2.acc)} |
| **C: fresh test (written before the final run, never tuned on)** | **${TEST_C.length}** | **${pct(evC.acc)}** | **${pct(evC2.acc)}** |

Set C is the honest generalisation estimate. With about 2 questions per topic it is small, so expect roughly ±5 % uncertainty.

${cvTable.length ? `### Hyper-parameter search (3-fold grouped cross-validation on training seeds)

| L2 | char-gram weight | CV accuracy |
|---|---|---|
${cvTable.map((r) => `| ${r.L2} | ${r.charW} | ${pct(r.acc)} |`).join('\n')}
` : ''}
## Per-topic results (with keyword fallback)

| Intent | Seeds | Set A | Set C |
|---|---|---|---|
${rows}

## Misclassified test questions (set C)

${evC2.errors.length ? evC2.errors.map((e) => `- "${e.q}" → **${e.got}** (confidence ${(e.conf * 100).toFixed(0)} %), expected ${e.want}`).join('\n') : 'None.'}

## Improving it

Add phrasings to \`training/assistant/intents.js\` or \`seeds-extra.js\` (log real user questions from the demo), then run \`npm run train\`. Do not copy test questions into the seeds: the trainer refuses to run if you do.
`;
fs.writeFileSync(path.join(root, 'training', 'assistant', 'REPORT.md'), report);
console.log('Wrote training/assistant/REPORT.md');
