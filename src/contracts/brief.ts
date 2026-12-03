import type { OptionId, ProbeFeeling, ProbeKind } from './probes';

/** Deterministic per-probe outcome; "dont_know" is self-reported uncertainty, distinct from wrong or blank. */
export type ProbeOutcome = 'correct' | 'incorrect' | 'dont_know' | 'skipped' | 'unanswered';

export interface ProbeResult {
  feeling?: ProbeFeeling;
  hintOpened?: boolean | null;
  durationMs?: number | null;
  probeId: string;
  stepIndex: number;
  kind: ProbeKind;
  concept: string;
  questionMarkdown: string;
  selectedOptionId: OptionId | null;
  selectedOptionText: string | null;
  correctOptionId: OptionId;
  correctOptionText: string;
  isCorrect: boolean | null;      // set only when a math option was selected
  outcome: ProbeOutcome;
  explanation: string;
}

export function wasAnswered(result: ProbeResult): boolean {
  return result.outcome !== 'unanswered' && result.outcome !== 'skipped';
}

/** Deterministic tally for one kind of probe (core = main questions, retries = easier ones). */
export interface ProbeTally {
  total: number;        // core: planned steps; retries: easier probes served
  attempted: number;    // math options and self-reported uncertainty
  correct: number;
  incorrect: number;
  dontKnow: number;
  skipped?: number;     // absent on reports saved before Skip was available
}

export interface BriefCalibration {
  ratedCount: number;
  accurateCount: number;
  accuracyRate: number;
  lower: number;
  upper: number;
  topReason?: string;
}

/** The Tutor Brief dashboard, computed entirely from stored answers (no AI). */
export interface TutorBrief {
  /** Unique generation identity; optional for existing local reports. */
  reportId?: string;
  results: ProbeResult[];         // one per probe actually served
  notReachedConcepts: string[];   // planned steps the student never reached before submitting
  core: ProbeTally;
  retries: ProbeTally;
  strengths: string[];            // concepts answered correctly on the main probe
  gaps: string[];                 // concepts missed on the main probe (incorrect or IDK), whatever the retry outcome
  priorityStepIndex: number | null; // first step whose main answer was incorrect or unsure
  generatedAt: string;
  briefVersion: 6;
  calibration?: BriefCalibration;
  /** "Relevant from past sessions", added after the brief by `POST /api/brief/history`. */
  history?: BriefHistory;
}

export type BriefHistory =
  | { status: 'ready'; bullets: string[]; generatedAt: string; model: string; promptVersion: string }
  | { status: 'failed' };
