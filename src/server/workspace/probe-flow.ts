import type { ModelProbe } from '@/schemas/analysis';
import type { PrivateProbe, ProbeCursor, ProbeStep } from './schema';
import type { ProbeAnswer, ProbeKind, PublicProbing } from '@/contracts/probes';
import type { ProbeOutcome, ProbeResult } from '@/contracts/brief';
import type { AnswerRequest, PendingAnswer } from '@/schemas/probes';
import { toPublicProbe } from './projections';

/** A "generating" step older than this is treated as failed (e.g. the server restarted mid-call). */
export const STALE_GENERATION_MS = 2 * 60 * 1000;

/** Builds the stable public probe id for a step's main or easier probe, e.g. "s1-main". */
export function probeIdFor(stepIndex: number, kind: ProbeKind): string {
  return `s${stepIndex + 1}-${kind}`;
}

/** Gives a generated probe its stable server-side id (e.g. "s1-main"). */
export function toPrivateProbe(probe: ModelProbe, stepIndex: number, kind: ProbeKind): PrivateProbe {
  return { id: probeIdFor(stepIndex, kind), ...probe };
}

/** Returns the probe under the cursor, or null when finished or when that step is not generated yet. */
export function currentProbe(steps: ProbeStep[], cursor: ProbeCursor | null): PrivateProbe | null {
  if (!cursor) return null;
  const step = steps[cursor.stepIndex];
  if (!step || step.status !== 'ready') return null;
  return cursor.kind === 'main' ? step.main : step.easier;
}

/** Classifies one answer against a probe's key. */
export function outcomeFor(probe: PrivateProbe, answer: ProbeAnswer | null): ProbeOutcome {
  if (answer === null) return 'unanswered';
  if (answer === 'SKIP') return 'skipped';
  if (answer === 'IDK') return 'dont_know';
  return answer === probe.correctOptionId ? 'correct' : 'incorrect';
}

/** Next, Skip and early finish store the same response on the exact question shown. */
export function recordProbeResponse(step: ProbeStep, kind: ProbeKind, response: Omit<PendingAnswer, 'probeId'>): ProbeStep {
  const hintField = `${kind}HintOpened` as const;
  return {
    ...step,
    [`${kind}Answer`]: response.answer,
    [`${kind}Feeling`]: response.feeling,
    ...(response.durationMs !== undefined ? { [`${kind}DurationMs`]: response.durationMs } : {}),
    [hintField]: step[hintField] || response.hintOpened || false,
  };
}

/**
 * Records an answer to the current probe and moves the cursor.
 * A skipped or correct main goes to the next step. A wrong or unsure answer serves that step's easier
 * probe (at most once per step); any easier answer goes to the next step. Past the last step
 * the cursor becomes null.
 * @returns New steps and cursor; inputs are not mutated.
 */
export function advance(
  steps: ProbeStep[],
  cursor: ProbeCursor,
  answer: ProbeAnswer,
  details: Pick<AnswerRequest, 'hintOpened' | 'feeling' | 'durationMs'> = {},
): { steps: ProbeStep[]; cursor: ProbeCursor | null } {
  const step = steps[cursor.stepIndex];
  const probe = cursor.kind === 'main' ? step.main : step.easier;
  if (!probe) throw new Error(`Step ${cursor.stepIndex} has no ${cursor.kind} probe to answer`);

  const nextMain: ProbeCursor | null =
    cursor.stepIndex + 1 < steps.length ? { stepIndex: cursor.stepIndex + 1, kind: 'main' } : null;

  let updated = recordProbeResponse(step, cursor.kind, { ...details, answer });
  let next = nextMain;
  if (cursor.kind === 'main') {
    const outcome = outcomeFor(probe, answer);
    const needsRetry = outcome === 'incorrect' || outcome === 'dont_know';
    updated = { ...updated, easierServed: needsRetry };
    next = needsRetry ? { stepIndex: cursor.stepIndex, kind: 'easier' } : nextMain;
  }

  return { steps: steps.map((s) => (s.index === step.index ? updated : s)), cursor: next };
}

function isStale(step: ProbeStep, now: number): boolean {
  return (
    step.status === 'generating' &&
    step.generationStartedAt !== null &&
    now - Date.parse(step.generationStartedAt) > STALE_GENERATION_MS
  );
}

/**
 * Picks the step whose pair should be generated next: the first step up to one ahead of the cursor
 * that is pending, failed (only when `includeFailed`), or stuck generating.
 * @returns The step index, or null when the buffer is full or the flow is finished.
 */
export function stepToGenerate(
  steps: ProbeStep[],
  cursor: ProbeCursor | null,
  { includeFailed, now = Date.now() }: { includeFailed: boolean; now?: number },
): number | null {
  if (!cursor) return null;
  const lastInWindow = Math.min(cursor.stepIndex + 1, steps.length - 1);
  for (let i = cursor.stepIndex; i <= lastInWindow; i++) {
    const step = steps[i];
    if (step.status === 'pending' || isStale(step, now) || (includeFailed && step.status === 'failed')) {
      return i;
    }
  }
  return null;
}

/**
 * Joins served probes with their keys into deterministic results.
 * Only probes the student actually saw are included; steps never reached are returned separately.
 */
export function computeResults(
  steps: ProbeStep[],
  cursor: ProbeCursor | null,
): { results: ProbeResult[]; notReachedConcepts: string[] } {
  const results: ProbeResult[] = [];
  const notReachedConcepts: string[] = [];

  for (const step of steps) {
    const reached = cursor === null || step.index <= cursor.stepIndex;
    if (!reached || !step.main) {
      notReachedConcepts.push(step.concept);
      continue;
    }
    results.push(toResult(step, step.main, 'main', step.mainAnswer));
    if (step.easierServed && step.easier) {
      results.push(toResult(step, step.easier, 'easier', step.easierAnswer));
    }
  }

  return { results, notReachedConcepts };
}

function toResult(step: ProbeStep, probe: PrivateProbe, kind: ProbeKind, answer: ProbeAnswer | null): ProbeResult {
  const outcome = outcomeFor(probe, answer);
  const selectedOption = probe.options.find(option => option.id === answer);
  return {
    feeling: step[`${kind}Feeling`],
    hintOpened: (kind === 'main' ? step.mainHintOpened : step.easierHintOpened) ?? null,
    durationMs: (kind === 'main' ? step.mainDurationMs : step.easierDurationMs) ?? null,
    probeId: probe.id,
    stepIndex: step.index,
    kind,
    concept: probe.concept,
    questionMarkdown: probe.questionMarkdown,
    selectedOptionId: selectedOption?.id ?? null,
    selectedOptionText: selectedOption?.textMarkdown ?? null,
    correctOptionId: probe.correctOptionId,
    correctOptionText: probe.options.find((o) => o.id === probe.correctOptionId)!.textMarkdown,
    isCorrect: outcome === 'correct' ? true : outcome === 'incorrect' ? false : null,
    outcome,
    explanation: probe.explanation,
  };
}

/**
 * Projects the private step list into the student-safe view: only the current probe (no key)
 * and progress. Buffered probes the student has not reached are never included.
 */
export function toPublicProbing(steps: ProbeStep[], cursor: ProbeCursor | null, revision: string): PublicProbing {
  const probe = currentProbe(steps, cursor);
  return {
    revision,
    current: probe ? toPublicProbe(probe) : null,
    progress: cursor
      ? { stepNumber: cursor.stepIndex + 1, totalSteps: steps.length, isEasier: cursor.kind === 'easier' }
      : null,
    waitingStatus: cursor && !probe ? steps[cursor.stepIndex].status : null,
    finished: cursor === null,
    needsPrefetch: stepToGenerate(steps, cursor, { includeFailed: false }) !== null,
  };
}
