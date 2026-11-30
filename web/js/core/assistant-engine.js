/**
 * Assistant answer engine (no LLM needed): trained intent model + knowledge
 * base + live telemetry. Used by the server (/api/assistant) and by the
 * browser when the server is unreachable.
 */
import MODEL_DATA from './assistant-model.js';
import { IntentModel } from './intent-model.js';
import { KNOWLEDGE, explainTelemetry } from './knowledge-base.js';
import { resolveIntent } from './intent-resolver.js';
const BY_ID = new Map(KNOWLEDGE.map((e) => [e.id, e]));
let model = null;
const getModel = () => (model ||= new IntentModel(MODEL_DATA));

export function classify(question) { return getModel().predict(question); }

/**
 * @returns {{answer:string, intent:string, confidence:number, source:string}}
 */
export function answerQuestion(question, telemetry) {
  const r = classify(question);
  const { intent, confidence } = resolveIntent(question, r);
  const parts = [];
  const hasIssue = telemetry && ((telemetry.faults || []).length || (telemetry.warns || []).length || ['FAULT', 'SAFE_STOP', 'REDUCED', 'DERATED'].includes(telemetry.status));
  if (intent === 'live_status') {
    parts.push(telemetry ? explainTelemetry(telemetry) : 'No fan is connected yet. Open the connection button (top right) and choose Simulation, Cloud or Bluetooth.');
    if (hasIssue) parts.push('Fix the cause, then press "Reset faults" on the Dashboard.');
  } else {
    const e = BY_ID.get(intent);
    if (intent === 'faults' && hasIssue) parts.push(explainTelemetry(telemetry));
    if (e) parts.push(['greeting', 'thanks', 'out_of_scope'].includes(intent) ? e.a : `**${e.title}**\n${e.a}`);
    // offer a close runner-up topic
    const second = r.top[1];
    if (second && second[1] > 0.25 && !['greeting', 'thanks', 'out_of_scope', 'live_status', intent].includes(second[0])) {
      const e2 = BY_ID.get(second[0]);
      if (e2) parts.push(`Related: you can also ask about "${e2.title}".`);
    }
  }
  return { answer: parts.join('\n\n'), intent, confidence: +confidence.toFixed(3), source: 'trained-model' };
}

export const modelInfo = () => ({ ...MODEL_DATA.meta, labels: MODEL_DATA.labels.length });
