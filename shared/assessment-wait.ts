import type { Protocol } from './ai';
// All five generation workspaces share one policy. Probes keep short explicit deadlines.
export const anthropicAssessmentWait = Object.freeze({
  timeoutMs: 30 * 60_000,
  idleTimeoutMs: 10 * 60_000,
});
export const compatibleGenerationWait = Object.freeze({ timeoutMs: 10 * 60_000 });
export function generationWait(
  protocol: Protocol,
): Readonly<{ timeoutMs: number; idleTimeoutMs?: number }> {
  return protocol === 'anthropic' ? anthropicAssessmentWait : compatibleGenerationWait;
}
