import { isDeepStrictEqual } from 'node:util';
import type { ModelAnalysis, ModelProbePair } from '@/schemas/analysis';
import { analysisReviewSchema, probeReviewSchema } from '@/schemas/review';
import type { ModelBrief, ModelHistory } from '@/schemas/brief';
import type { ModelSessionSummary } from '@/schemas/session';
import type { ModelLearnerProfile } from '@/schemas/profile';
import type {
  AnalyzeQuestionInput,
  BuildLearnerProfileInput,
  GenerateProbePairInput,
  GenerateTutorBriefInput,
  MathAnalysisProvider,
  RelevantHistoryInput,
  SummarizeSessionInput,
} from './provider';

/**
 * One or two observations per sample session. A given text appears in at most two sessions,
 * so the rebuilt profile cites one or two dates instead of every upload.
 */
const SAMPLE_SESSION_NOTES: Record<string, { summary: string; observations: ModelSessionSummary['observations'] }> = {
  'Multi-step linear equations': {
    summary: 'First session on linear equations. One-step equations were quick and correct, but expanding 2(x + 3) kept only the first term.',
    observations: [
      { category: 'struggle', text: 'Multiplied only the first term inside brackets.', quote: "That's 2x + 3 = 14." },
      { category: 'strength', text: 'Solved one-step equations quickly and correctly.', quote: 'I took away 5 from both sides.' },
    ],
  },
  'Linear equations review': {
    summary: 'The bracket slip showed up again, and a check caught a sign that did not flip when a term moved across the equals sign.',
    observations: [
      { category: 'struggle', text: 'Multiplied only the first term inside brackets.', quote: "So it's 2x plus 3?" },
      { category: 'struggle', text: 'Kept the sign when moving a term across the equals sign.', quote: "It's always the moving part that gets me." },
    ],
  },
  'Area models for expanding brackets': {
    summary: 'An area-model drawing fixed expansions after one early slip. Substitution checks still needed a prompt.',
    observations: [
      { category: 'what_works', text: 'Drawing an area model led to a correct expansion.', quote: 'Oh, so the 4 has to touch both pieces.' },
      { category: 'habit', text: 'Skips substitution checks unless asked.', quote: 'Do we have to?' },
    ],
  },
  'Equations with fractions and word problems': {
    summary: 'Brackets and moving terms were correct, including a negative multiplier. The student still asked to skip checks.',
    observations: [
      { category: 'what_works', text: 'Drawing an area model led to a correct expansion.', quote: 'I do the rectangle in my head now.' },
      { category: 'habit', text: 'Skips substitution checks unless asked.', quote: "Do I need to? It's simple." },
    ],
  },
};

const MOCK_PLAN: ModelAnalysis['probePlan'] = [
  { concept: 'Distributive property', intent: 'Check that the student multiplies every term inside the brackets.' },
  { concept: 'Inverse operations', intent: 'Check that the student undoes addition before division.' },
  { concept: 'Solving for x', intent: 'Check that the student divides to isolate the variable.' },
];

/** Fixture pairs per plan step. Main keys: B, C, B. Easier keys: B, B, B. */
const MOCK_PAIRS: ModelProbePair[] = [
  {
    main: {
      concept: 'Distributive property',
      questionMarkdown: 'What is $2(x + 3)$ expanded?',
      options: [
        { id: 'A', textMarkdown: '$2x + 3$' },
        { id: 'B', textMarkdown: '$2x + 6$' },
        { id: 'C', textMarkdown: '$x + 6$' },
        { id: 'D', textMarkdown: '$2x + 5$' },
      ],
      correctOptionId: 'B',
      explanation: 'Distribute the 2 across both terms inside the brackets: $2 \\cdot x$ and $2 \\cdot 3$.',
    },
    easier: {
      concept: 'Distributive property',
      questionMarkdown: 'Which expression equals $2(x + 1)$?',
      options: [
        { id: 'A', textMarkdown: '$2x + 1$' },
        { id: 'B', textMarkdown: '$2x + 2$' },
        { id: 'C', textMarkdown: '$x + 2$' },
        { id: 'D', textMarkdown: '$2x$' },
      ],
      correctOptionId: 'B',
      explanation: 'The 2 multiplies both $x$ and $1$.',
    },
  },
  {
    main: {
      concept: 'Inverse operations',
      questionMarkdown: 'To isolate $2x$ in $2x + 6 = 14$, what should you do first?',
      options: [
        { id: 'A', textMarkdown: 'Divide both sides by 2' },
        { id: 'B', textMarkdown: 'Multiply both sides by 2' },
        { id: 'C', textMarkdown: 'Subtract 6 from both sides' },
        { id: 'D', textMarkdown: 'Add 6 to both sides' },
      ],
      correctOptionId: 'C',
      explanation: 'Subtracting 6 undoes the addition, isolating the term with x.',
    },
    easier: {
      concept: 'Inverse operations',
      questionMarkdown: 'To get $x$ alone in $x + 6 = 10$, what do you do to both sides?',
      options: [
        { id: 'A', textMarkdown: 'Add 6' },
        { id: 'B', textMarkdown: 'Subtract 6' },
        { id: 'C', textMarkdown: 'Multiply by 6' },
        { id: 'D', textMarkdown: 'Divide by 6' },
      ],
      correctOptionId: 'B',
      explanation: 'Subtracting 6 undoes adding 6.',
    },
  },
  {
    main: {
      concept: 'Solving for x',
      questionMarkdown: 'Given $3x = 15$, what is $x$?',
      options: [
        { id: 'A', textMarkdown: '$x = 2$' },
        { id: 'B', textMarkdown: '$x = 5$' },
        { id: 'C', textMarkdown: '$x = 6$' },
        { id: 'D', textMarkdown: '$x = 16$' },
      ],
      correctOptionId: 'B',
      explanation: 'Dividing both sides by 3 gives $x = 5$.',
    },
    easier: {
      concept: 'Solving for x',
      questionMarkdown: 'If $2x = 6$, what is $x$?',
      options: [
        { id: 'A', textMarkdown: '$x = 1$' },
        { id: 'B', textMarkdown: '$x = 3$' },
        { id: 'C', textMarkdown: '$x = 5$' },
        { id: 'D', textMarkdown: '$x = 8$' },
      ],
      correctOptionId: 'B',
      explanation: 'Dividing both sides by 2 gives $x = 3$.',
    },
  },
];

const HINTS = ['Look at the number outside the brackets. What does it multiply?', 'Look at what was added. How could you undo that?', 'Try picturing equal groups.'];
MOCK_PAIRS.forEach((pair, index) => { pair.main.hint = HINTS[index]; pair.easier.hint = HINTS[index]; });

const MOCK_ANALYSIS: ModelAnalysis = {
  parsedQuestionMarkdown: 'Solve $2(x + 3) = 14$.',
  topic: 'Linear equations',
  estimatedQuestionGrade: 'Grade 9',
  gradeDifficulty: 'on_grade',
  breakdown: [
    {
      title: 'Distributive property',
      description: 'Expand brackets carefully before combining like terms.',
    },
    {
      title: 'Equation balance',
      description: 'Apply the same inverse operation to both sides of the equation.',
    },
    {
      title: 'Isolating a variable',
      description: 'Simplify step by step until the variable stands alone.',
    },
  ],
  probePlan: MOCK_PLAN,
  firstPair: MOCK_PAIRS[0],
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-10-03" becomes "Oct 3". Unrecognized values are left unchanged. */
function shortDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${MONTHS[Number(match[2]) - 1]} ${Number(match[3])}`;
}

function citeDates(dates: string[]): string {
  const labels = dates.map(shortDate);
  if (labels.length <= 1) return labels[0] ?? '';
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, and ${labels.at(-1)}`;
}

/**
 * Deterministic, schema-valid fixture provider. Used whenever AI_MOCK_MODE=true and in all
 * automated tests, regardless of whether an ANTHROPIC_API_KEY is configured (IMPLEMENTATION_PLAN.md
 * Section 6.3: standard tests must never call the paid Anthropic API).
 */
export class MockAnalysisProvider implements MathAnalysisProvider {
  async analyzeQuestion(_input: AnalyzeQuestionInput): Promise<ModelAnalysis> {
    return structuredClone(MOCK_ANALYSIS);
  }

  /** Offline allowlist only: never approves arbitrary mathematical content. */
  async reviewAnalysis(_input: AnalyzeQuestionInput, candidate: ModelAnalysis) {
    const approved = isDeepStrictEqual(candidate, MOCK_ANALYSIS);
    return analysisReviewSchema.parse(Object.fromEntries(Object.keys(analysisReviewSchema.shape).map((key) => [key, approved])));
  }

  async reviewProbePair(input: GenerateProbePairInput, candidate: ModelProbePair) {
    const approved = isDeepStrictEqual(candidate, MOCK_PAIRS[input.stepIndex])
      && isDeepStrictEqual(input.plan, MOCK_PLAN)
      && input.parsedQuestionMarkdown === MOCK_ANALYSIS.parsedQuestionMarkdown;
    return probeReviewSchema.parse(Object.fromEntries(Object.keys(probeReviewSchema.shape).map((key) => [key, approved])));
  }

  async generateProbePair(input: GenerateProbePairInput): Promise<ModelProbePair> {
    const pair = MOCK_PAIRS[input.stepIndex];
    if (!pair) throw new Error(`Mock provider has no probe pair for step ${input.stepIndex}`);
    return structuredClone(pair);
  }

  async generateTutorBrief(input: GenerateTutorBriefInput): Promise<ModelBrief> {
    const correctResults = input.results.filter((r) => r.outcome === 'correct');
    const incorrectResults = input.results.filter((r) => r.outcome === 'incorrect');
    const dontKnowResults = input.results.filter((r) => r.outcome === 'dont_know');
    const attemptedCount = correctResults.length + incorrectResults.length + dontKnowResults.length;
    const hasMissingEvidence =
      input.notReachedConcepts.length > 0 || input.results.some((r) => r.outcome === 'unanswered' || r.outcome === 'skipped');

    return {
      summary: `Student attempted ${attemptedCount} of ${input.results.length} practice questions, getting ${correctResults.length} correct.`,
      gradeAssessment: correctResults.length + incorrectResults.length > 0
        ? 'Responses are broadly consistent with on-grade Grade 9 expectations.'
        : 'There are no math answers to assess.',
      strengths: correctResults.map((r) => ({
        observation: `Correctly answered the "${r.concept}" practice question.`,
        evidence: `Practice question ${r.stepIndex + 1} (${r.kind === 'easier' ? 'easier retry' : 'main'}): selected ${r.selectedOptionId}.`,
      })),
      possibleGaps: [
        ...incorrectResults.map((r) => ({
          observation: `May need review of "${r.concept}".`,
          evidence: `Practice question ${r.stepIndex + 1} (${r.kind === 'easier' ? 'easier retry' : 'main'}): selected ${r.selectedOptionId}, correct answer was ${r.correctOptionId}.`,
        })),
        ...dontKnowResults.map((r) => ({
          observation: `Reported being unsure about "${r.concept}".`,
          evidence: `Practice question ${r.stepIndex + 1} (${r.kind === 'easier' ? 'easier retry' : 'main'}): selected "I'm not sure".`,
        })),
      ],
      whiteboardObservations: input.whiteboardPng ? ['Work shown is legible and follows the expected solution steps.'] : [],
      suggestedStartingPoint: 'Review the distributive property before moving to multi-step equations.',
      limitations: hasMissingEvidence ? ['Only answered questions provide evidence about understanding.'] : [],
    };
  }

  async summarizeSession(input: SummarizeSessionInput): Promise<ModelSessionSummary> {
    const header = input.transcriptText.match(/^Session:\s*(.+)$/m)?.[1].trim();
    const notes = (header && SAMPLE_SESSION_NOTES[header]) || {
      summary: `Mock summary of the ${input.sessionDate} session with ${input.whiteboards.length} whiteboard image(s).`,
      observations: [{ category: 'habit' as const, text: 'Needs a prompt before checking an answer.' }],
    };
    return {
      title: (header || `Session on ${input.sessionDate}`).slice(0, 80),
      summary: notes.summary,
      observations: structuredClone(notes.observations),
    };
  }

  /** Groups observations with the same text into one active item citing every session. */
  async buildLearnerProfile(input: BuildLearnerProfileInput): Promise<ModelLearnerProfile> {
    const items = new Map<string, ModelLearnerProfile['items'][number]>();
    for (const session of input.sessions) {
      for (const observation of session.observations) {
        const item = items.get(observation.text) ?? { category: observation.category, text: observation.text, status: 'active', evidence: [] };
        item.evidence.push({ sessionId: session.sessionId, ...(observation.quote ? { quote: observation.quote } : {}) });
        items.set(observation.text, item);
      }
    }
    const grouped = [...items.values()].slice(0, 20);
    const struggle = grouped.find((item) => item.category === 'struggle');
    return { nextFocus: struggle ? `Revisit: ${struggle.text}` : '', items: grouped };
  }

  /** Cites the first three profile items with their evidence dates; `[]` for an empty profile. */
  async relevantHistory(input: RelevantHistoryInput): Promise<ModelHistory> {
    const opening: Record<string, string> = {
      struggle: 'Worth revisiting',
      strength: 'Already reliable',
      what_works: 'Has worked before',
      habit: 'Still needs a nudge',
    };
    return {
      bullets: input.profile.items.slice(0, 3).map((item) => {
        if (item.evidence.length === 0) return item.text;
        const note = item.text.replace(/\.\s*$/, '');
        return `${opening[item.category] ?? 'From earlier'}: ${note} (${citeDates(item.evidence.map((entry) => entry.date))}).`;
      }),
    };
  }
}
