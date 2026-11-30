# Training the AeroHalo assistant model

```bash
npm run train              # cross-validated hyper-parameter search + final model (~1 min)
npm run train -- --quick   # reuse the stored best hyper-parameters
node tests/assistant-model.test.mjs
```

| File | Purpose |
|---|---|
| `assistant/intents.js` | hand-written seed questions per topic, synonym groups, prefixes/suffixes for augmentation |
| `assistant/seeds-extra.js` | second batch of seeds with wider vocabulary |
| `assistant/test-set.js` | held-out questions: **A** (development), **B** (now part of training), **C** (fresh final test, never tuned on) |
| `train-assistant.mjs` | augmentation → TF-IDF hashed features → softmax regression → int8 quantisation → evaluation |
| `assistant/REPORT.md` | generated metrics: accuracy, cross-validation table, per-topic results, mistakes |

Output: `web/js/core/assistant-model.js`, used by `web/js/core/assistant-engine.js` on the server and in the browser.
The featuriser in `web/js/core/intent-model.js` is shared by training and inference, so they cannot drift apart.

To teach it new questions, add phrasings to the seed files (real questions from demos are best) and retrain. The trainer refuses to run if a seed duplicates a test question.
