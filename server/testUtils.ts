import { tokenize } from './agents/matchingAgent.js';

/** Test helper: true when no distinctive token of `secret` appears in any question. */
export function verifyEvidenceNotLeaked(questions: string[], secret: string): boolean {
  const q = tokenize(questions.join(' '));
  return ![...tokenize(secret)].some((t) => t.length >= 5 && q.has(t));
}
