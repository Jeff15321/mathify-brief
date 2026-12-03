import type { ProbeKind } from '@/contracts/probes';
import { wasAnswered, type ProbeResult, type ProbeTally, type TutorBrief } from '@/contracts/brief';

export type BriefSummary = Pick<TutorBrief, 'core' | 'retries' | 'strengths' | 'gaps' | 'priorityStepIndex'>;

const MISSED = new Set(['incorrect', 'dont_know']);

/** Counts outcomes for one probe kind; `total` is supplied because unreached steps have no result. */
function tally(results: ProbeResult[], kind: ProbeKind, total: number): ProbeTally {
  const ofKind = results.filter((r) => r.kind === kind);
  return {
    total,
    attempted: ofKind.filter(wasAnswered).length,
    correct: ofKind.filter((r) => r.outcome === 'correct').length,
    incorrect: ofKind.filter((r) => r.outcome === 'incorrect').length,
    dontKnow: ofKind.filter((r) => r.outcome === 'dont_know').length,
    skipped: ofKind.filter((r) => r.outcome === 'skipped').length,
  };
}

/**
 * Derives every Tutor Brief dashboard figure from the deterministic per-probe results.
 * Strengths and gaps are judged on the main probe alone: a missed main question is a possible gap even
 * when the easier retry was answered correctly (the retry outcome shows in `retries` and the priority card).
 * @param results - One result per served probe, in step order (see `computeResults`).
 * @param notReachedConcepts - Planned steps the student never reached; they count toward core `total`.
 */
export function summarizeBrief(results: ProbeResult[], notReachedConcepts: string[]): BriefSummary {
  const mains = results.filter((r) => r.kind === 'main');
  const easierByStep = new Map(results.filter((r) => r.kind === 'easier').map((r) => [r.stepIndex, r]));

  const strengths: string[] = [];
  const gaps: string[] = [];
  for (const main of mains) {
    if (main.outcome === 'correct') {
      strengths.push(main.concept);
    } else if (MISSED.has(main.outcome)) {
      gaps.push(main.concept);
    }
  }

  // Prefer confirmed gaps (both main and easier missed) over partial/unverified misses.
  const missed = mains.filter((r) => MISSED.has(r.outcome));
  const confirmedGap = missed.find((r) => {
    const retry = easierByStep.get(r.stepIndex);
    return retry !== undefined && MISSED.has(retry.outcome);
  });
  const priority = confirmedGap ?? missed[0];

  return {
    core: tally(results, 'main', mains.length + notReachedConcepts.length),
    retries: tally(results, 'easier', easierByStep.size),
    strengths,
    gaps,
    priorityStepIndex: priority ? priority.stepIndex : null,
  };
}
