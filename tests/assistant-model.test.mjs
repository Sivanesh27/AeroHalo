/** Checks the shipped (quantised) assistant model still meets its quality bar. Run: node tests/assistant-model.test.mjs */
import { TEST, TEST_C } from '../training/assistant/test-set.js';
import { answerQuestion, classify, modelInfo } from '../web/js/core/assistant-engine.js';
import { SimulatedDevice } from '../web/js/core/simulated-device.js';

let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); if (!ok) failures++; };
const acc = (set) => set.filter(([q, want]) => classify(q).intent === want).length / set.length;

const info = modelInfo();
check('Model loads', info.intents >= 29, `${info.intents} intents, trained ${info.trainedAt}`);
check('Fresh test set C accuracy >= 85 %', acc(TEST_C) >= 0.85, `${(acc(TEST_C) * 100).toFixed(1)} %`);
check('Dev set A accuracy >= 85 %', acc(TEST) >= 0.85, `${(acc(TEST) * 100).toFixed(1)} %`);

// live-status answers use real telemetry
const dev = new SimulatedDevice();
dev.handle({ t: 'cmd', c: 'power', on: true });
for (let i = 0; i < 150; i++) dev.stepOnce(0.1);
dev.sim.filter = 0.9;
for (let i = 0; i < 300; i++) dev.stepOnce(0.1);
const r = answerQuestion('why did the fan slow down?', dev.telemetry());
check('Explains a live fault from telemetry', /Intake blocked/i.test(r.answer), `intent ${r.intent}`);
const o = answerQuestion('what is the capital of japan', null);
check('Politely declines off-topic questions', o.intent === 'out_of_scope', o.intent);

console.log(failures ? `\n${failures} FAILED` : '\nAssistant model checks passed');
process.exit(failures ? 1 : 0);
