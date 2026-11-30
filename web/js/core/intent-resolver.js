/**
 * Turns a model prediction into the final intent. When the model is unsure,
 * keyword search over the knowledge base is used as a cross-check. Shared by
 * the live assistant and the trainer's end-to-end evaluation.
 */
import { searchKnowledge } from './knowledge-base.js';

export const CONFIDENCE_MIN = 0.4;

export function resolveIntent(question, pred) {
  let intent = pred.intent, confidence = pred.confidence;
  if (confidence < CONFIDENCE_MIN) {
    const kw = searchKnowledge(question, 1)[0];
    if (kw && pred.top.some(([l]) => l === kw.id)) intent = kw.id;      // keywords agree with a runner-up
    else if (kw && confidence < 0.2) { intent = kw.id; confidence = 0.2; }
    else if (!kw && confidence < 0.2) intent = 'out_of_scope';
  }
  return { intent, confidence };
}
