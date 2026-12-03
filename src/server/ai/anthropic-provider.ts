import { analysisModel, summaryModel } from './models';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import type { ModelAnalysis, ModelProbePair } from '@/schemas/analysis';
import {
  modelAnalysisSchema,
  modelProbePairSchema,
  validateAnalysisStructure,
  validateProbePair,
} from '@/schemas/analysis';
import { modelBriefSchema, modelHistorySchema, type ModelBrief, type ModelHistory } from '@/schemas/brief';
import { analysisReviewSchema, probeReviewSchema } from '@/schemas/review';
import { modelSessionSummarySchema, type ModelSessionSummary } from '@/schemas/session';
import { modelLearnerProfileSchema, type ModelLearnerProfile } from '@/schemas/profile';
import type { ProbeResult } from '@/contracts/brief';
import { FEELING_LABELS } from '@/contracts/probes';
import { HISTORY_SYSTEM_PROMPT, PROFILE_SYSTEM_PROMPT, REVIEW_SYSTEM_PROMPT, SESSION_SUMMARY_SYSTEM_PROMPT } from './prompts';
import { ANALYSIS_SYSTEM_PROMPT, BRIEF_SYSTEM_PROMPT, PROBE_PAIR_SYSTEM_PROMPT } from './prompts';
import { filesToContentBlocks } from './format-inputs';
import type {
  AnalyzeQuestionInput,
  BuildLearnerProfileInput,
  GenerateProbePairInput,
  GenerateTutorBriefInput,
  MathAnalysisProvider,
  RelevantHistoryInput,
  SummarizeSessionInput,
} from './provider';

const ANALYSIS_MAX_TOKENS = 8192;
const HISTORY_MAX_TOKENS = 1024;
const PROFILE_MAX_TOKENS = 4096;
const PROBE_PAIR_MAX_TOKENS = 4096;
const BRIEF_MAX_TOKENS = 4096;
const SESSION_SUMMARY_MAX_TOKENS = 2048;
const MAX_TRANSCRIPT_CHARS = 120_000;

/**
 * The Anthropic Messages API implementation of the Mathify model operations. Only `analyzeQuestion`
 * and `generateProbePair` are called today; `generateTutorBrief` is kept for future whiteboard analysis.
 */
export interface ProviderInstrumentation {
  beforeRequest?: () => void;
  onUsage?: (usage: { operation: string; model: string; inputTokens: number; outputTokens: number; durationMs: number }) => void;
  analysisPrompt?: string;
  pairPrompt?: string;
  maxRetries?: number;
}
export class AnthropicAnalysisProvider implements MathAnalysisProvider {
  private client: Anthropic;
  private model: string;
  private summaryModel: string;

  constructor(private readonly instrumentation: ProviderInstrumentation = {}) {
    this.client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: instrumentation.maxRetries, timeout: 90_000 });
    this.model = analysisModel();
    this.summaryModel = summaryModel();
  }

  async reviewAnalysis(input: AnalyzeQuestionInput, candidate: ModelAnalysis) {
    return this.createStructured({
      system: REVIEW_SYSTEM_PROMPT, maxTokens: 4096, schema: analysisReviewSchema,
      operation: 'an analysis review',
      content: [
        { type: 'text', text: JSON.stringify({ grade: input.grade, originalQuestion: input.questionText, learnerContext: input.learnerContext, candidate }) },
        ...filesToContentBlocks(input.files),
      ],
    });
  }

  async reviewProbePair(input: GenerateProbePairInput, candidate: ModelProbePair) {
    return this.createStructured({
      system: REVIEW_SYSTEM_PROMPT, maxTokens: 4096, schema: probeReviewSchema,
      operation: 'a practice question review',
      content: [{ type: 'text', text: JSON.stringify({ ...input, candidate }) }],
    });
  }

  async analyzeQuestion(input: AnalyzeQuestionInput): Promise<ModelAnalysis> {
    const textSummary = input.questionText.trim().length > 0 ? input.questionText.trim() : null;

    const parsed = await this.createStructured({
      system: this.instrumentation.analysisPrompt ?? ANALYSIS_SYSTEM_PROMPT,
      maxTokens: ANALYSIS_MAX_TOKENS,
      schema: modelAnalysisSchema,
      operation: 'an analysis',
      content: [
        {
          type: 'text',
          text: `Grade: ${input.grade}.${textSummary ? ` Typed question: ${textSummary}` : ' No typed question was provided; use the attached files.'}${learnerContextLine(input.learnerContext)}${feedbackContextLine(input.feedbackContext)}`,
        },
        ...filesToContentBlocks(input.files),
      ],
    });

    const structuralErrors = validateAnalysisStructure(parsed);
    if (structuralErrors.length > 0) {
      throw new Error(`Model output failed structural validation: ${structuralErrors.join('; ')}`);
    }
    return parsed;
  }

  async generateProbePair(input: GenerateProbePairInput): Promise<ModelProbePair> {
    const planText = input.plan
      .map((item, index) => `${index + 1}. ${item.concept}: ${item.intent}`)
      .join('\n');
    const step = input.plan[input.stepIndex];

    const parsed = await this.createStructured({
      system: this.instrumentation.pairPrompt ?? PROBE_PAIR_SYSTEM_PROMPT,
      maxTokens: PROBE_PAIR_MAX_TOKENS,
      schema: modelProbePairSchema,
      operation: 'practice questions',
      content: [
        {
          type: 'text',
          text: [
            `Grade: ${input.grade}.`,
            `Parsed problem: ${input.parsedQuestionMarkdown}`,
            `Probe plan:\n${planText}`,
            `Write the main and easier probes for step ${input.stepIndex + 1} ("${step.concept}").`,
          ].join('\n') + learnerContextLine(input.learnerContext) + feedbackContextLine(input.feedbackContext),
        },
      ],
    });

    const structuralErrors = validateProbePair(parsed);
    if (structuralErrors.length > 0) {
      throw new Error(`Model output failed structural validation: ${structuralErrors.join('; ')}`);
    }
    return parsed;
  }

  async generateTutorBrief(input: GenerateTutorBriefInput): Promise<ModelBrief> {
    const contentBlocks = filesToContentBlocks(input.files);
    if (input.whiteboardPng) {
      contentBlocks.push({
        type: 'image',
        source: { type: 'base64', media_type: 'image/png', data: input.whiteboardPng.toString('base64') },
      });
    }

    const resultsSummary = formatResults(input.results);

    const textSummary = input.questionText.trim().length > 0 ? input.questionText.trim() : null;

    return this.createStructured({
      system: BRIEF_SYSTEM_PROMPT,
      maxTokens: BRIEF_MAX_TOKENS,
      schema: modelBriefSchema,
      operation: 'a tutor brief',
      content: [
        {
          type: 'text',
          text: [
            `Grade: ${input.grade}.`,
            textSummary ? `Typed question: ${textSummary}` : 'No typed question was provided.',
            `Parsed question: ${input.analysis.parsedQuestionMarkdown}`,
            `Topic: ${input.analysis.topic}`,
            `Practice question results:\n${resultsSummary || '(none)'}`,
            input.notReachedConcepts.length > 0
              ? `Steps not reached before submitting: ${input.notReachedConcepts.join('; ')}`
              : 'All planned steps were reached.',
            input.whiteboardPng
              ? 'A final whiteboard image is attached as the last image content block.'
              : 'No whiteboard image was submitted.',
          ].join('\n'),
        },
        ...contentBlocks,
      ],
    });
  }

  async summarizeSession(input: SummarizeSessionInput): Promise<ModelSessionSummary> {
    const transcript = input.transcriptText.length > MAX_TRANSCRIPT_CHARS
      ? `${input.transcriptText.slice(0, MAX_TRANSCRIPT_CHARS)}\n[Transcript truncated after ${MAX_TRANSCRIPT_CHARS} characters.]`
      : input.transcriptText;

    return this.createStructured({
      system: SESSION_SUMMARY_SYSTEM_PROMPT,
      maxTokens: SESSION_SUMMARY_MAX_TOKENS,
      schema: modelSessionSummarySchema,
      operation: 'a session summary',
      model: this.summaryModel,
      content: [
        {
          type: 'text',
          text: [
            `Grade: ${input.grade}.`,
            `Session date: ${input.sessionDate}.`,
            `Tutor notes: ${input.tutorNotes.trim() || '(none)'}`,
            `Transcript:\n${transcript}`,
          ].join('\n'),
        },
        ...filesToContentBlocks(input.whiteboards),
      ],
    });
  }

  async buildLearnerProfile(input: BuildLearnerProfileInput): Promise<ModelLearnerProfile> {
    return this.createStructured({
      system: PROFILE_SYSTEM_PROMPT,
      maxTokens: PROFILE_MAX_TOKENS,
      schema: modelLearnerProfileSchema,
      operation: 'a learner profile',
      model: this.summaryModel,
      content: [{ type: 'text', text: JSON.stringify(input) }],
    });
  }

  async relevantHistory(input: RelevantHistoryInput): Promise<ModelHistory> {
    return this.createStructured({
      system: HISTORY_SYSTEM_PROMPT,
      maxTokens: HISTORY_MAX_TOKENS,
      schema: modelHistorySchema,
      operation: 'relevant history',
      model: this.summaryModel,
      content: [
        {
          type: 'text',
          text: [
            `Grade: ${input.grade}.`,
            `Parsed question: ${input.parsedQuestionMarkdown}`,
            `Topic: ${input.topic}`,
            `Practice question results:\n${formatResults(input.results) || '(none)'}`,
            input.notReachedConcepts.length > 0
              ? `Steps not reached before submitting: ${input.notReachedConcepts.join('; ')}`
              : 'All planned steps were reached.',
            `Learner profile: ${JSON.stringify(input.profile)}`,
          ].join('\n'),
        },
      ],
    });
  }

  /**
   * Sends one structured-output Messages API request and parses the JSON result with `schema`.
   * @throws Error on refusal, truncation, missing text, or invalid JSON/shape.
   */
  private async createStructured<T extends z.ZodType>({
    system,
    maxTokens,
    schema,
    content,
    operation,
    model = this.model,
  }: {
    system: string;
    maxTokens: number;
    schema: T;
    content: Anthropic.ContentBlockParam[];
    operation: string;
    model?: string;
  }): Promise<z.infer<T>> {
    this.instrumentation.beforeRequest?.();
    const started = performance.now();
    const message = await this.client.messages.create({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content }],
      output_config: { format: zodOutputFormat(schema) },
    });

    this.instrumentation.onUsage?.({ operation, model: message.model, inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens, durationMs: performance.now() - started });
    if (message.stop_reason === 'refusal') {
      throw new Error(`Model refused to generate ${operation} for this input`);
    }

    const textBlock = message.content.find((block) => block.type === 'text');
    if (!textBlock || message.stop_reason === 'max_tokens') {
      throw new Error('Model response was missing or truncated');
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(textBlock.text);
    } catch {
      throw new Error('Model did not return valid JSON');
    }

    return schema.parse(parsedJson);
  }
}

function learnerContextLine(learnerContext: string | undefined): string {
  return learnerContext ? `\nLearner context (tutor-only, from past sessions):\n${learnerContext}` : '';
}

function feedbackContextLine(feedbackContext: string | undefined): string {
  return feedbackContext ? `\nTutor feedback calibration (tutor-only, from past briefs; never mention to student):\n${feedbackContext}` : '';
}

function formatResults(results: ProbeResult[]): string {
  return results
    .map((r) => {
      let answer = 'unanswered';
      if (r.outcome === 'dont_know') answer = 'selected "I\'m not sure"';
      else if (r.outcome === 'skipped') answer = 'skipped';
      else if (r.selectedOptionId) answer = `selected ${r.selectedOptionId} (${r.selectedOptionText})`;
      const feeling = r.feeling ? `; studentFeeling="${FEELING_LABELS[r.feeling]}"` : '';
      return `- [${r.probeId}] step=${r.stepIndex + 1} kind=${r.kind} concept="${r.concept}" ${answer}; correct=${r.correctOptionId}; outcome=${r.outcome}${feeling}`;
    })
    .join('\n');
}

/**
 * Stage 0 smoke helper only: one minimal text-only live Messages API call, gated by
 * RUN_LIVE_AI_SMOKE=1 and a configured ANTHROPIC_API_KEY. Never logs the key.
 */
export async function runLiveTextSmokeTest(): Promise<{ ok: boolean; message: string }> {
  if (process.env.RUN_LIVE_AI_SMOKE !== '1' || !process.env.ANTHROPIC_API_KEY) {
    return { ok: false, message: 'skipped (key/opt-in missing)' };
  }

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const model = analysisModel();

  const response = await client.messages.create({
    model,
    max_tokens: 16,
    messages: [{ role: 'user', content: 'Reply with exactly the word: pong' }],
  });

  const text = response.content.find((block) => block.type === 'text')?.text ?? '';
  return { ok: text.trim().length > 0, message: 'live call completed' };
}
