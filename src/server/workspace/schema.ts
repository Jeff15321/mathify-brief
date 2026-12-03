import { z } from 'zod';
import { ALLOWED_MIME_TYPES, ASSET_KINDS } from '@/contracts/assets';
import { optionIdSchema, probeAnswerSchema, probeFeelingSchema } from '@/schemas/probes';
import {
  breakdownStepSchema,
  gradeDifficultySchema,
  probeOptionSchema,
  probePlanItemSchema,
} from '@/schemas/analysis';

export const storedAssetSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(ASSET_KINDS),
  fileName: z.string().min(1),
  mimeType: z.enum(ALLOWED_MIME_TYPES),
  sizeBytes: z.number().int().nonnegative(),
  createdAt: z.string().min(1),
});

export const demoProfileSchema = z.object({
  displayName: z.literal('Demo Student'),
  grade: z.literal(9),
});

export const privateProbeSchema = z.object({
  id: z.string().min(1),
  concept: z.string().min(1),
  questionMarkdown: z.string().min(1),
  options: z.array(probeOptionSchema),
  hint: z.string().optional(),
  correctOptionId: optionIdSchema,
  explanation: z.string().min(1),
});

export const analysisStoredSchema = z.object({
  preparationDurationMs: z.number().nonnegative().optional(),
  parsedQuestionMarkdown: z.string().min(1),
  topic: z.string().min(1),
  estimatedQuestionGrade: z.string().min(1),
  gradeDifficulty: gradeDifficultySchema,
  breakdown: z.array(breakdownStepSchema),
  probePlan: z.array(probePlanItemSchema),
  generatedAt: z.string().min(1),
  model: z.string().min(1),
  promptVersion: z.enum(['analysis-v2', 'analysis-v3', 'analysis-v4', 'analysis-v5']),
  analysisVersion: z.literal(1),
  profileUpdatedAt: z.string().optional(),
});

export const probeKindSchema = z.enum(['main', 'easier']);

export const probeStepSchema = z.object({
  index: z.number().int().nonnegative(),
  concept: z.string().min(1),
  promptVersion: z.enum(['analysis-v3', 'probe-pair-v3', 'analysis-v4', 'probe-pair-v4', 'analysis-v5', 'probe-pair-v5']).optional(),
  status: z.enum(['pending', 'generating', 'ready', 'failed']),
  generationStartedAt: z.string().nullable(),
  main: privateProbeSchema.nullable(),
  easier: privateProbeSchema.nullable(),
  mainAnswer: probeAnswerSchema.nullable(),
  easierAnswer: probeAnswerSchema.nullable(),
  mainFeeling: probeFeelingSchema.optional(),
  easierFeeling: probeFeelingSchema.optional(),
  easierServed: z.boolean(),
  mainHintOpened: z.boolean().optional(),
  easierHintOpened: z.boolean().optional(),
  mainDurationMs: z.number().nonnegative().optional(),
  easierDurationMs: z.number().nonnegative().optional(),
});

export const probeCursorSchema = z.object({
  stepIndex: z.number().int().nonnegative(),
  kind: probeKindSchema,
});

export const probeOutcomeSchema = z.enum(['correct', 'incorrect', 'dont_know', 'skipped', 'unanswered']);

export const probeResultSchema = z.object({
  feeling: probeFeelingSchema.optional(),
  hintOpened: z.boolean().nullable().optional(),
  durationMs: z.number().nonnegative().nullable().optional(),
  probeId: z.string().min(1),
  stepIndex: z.number().int().nonnegative(),
  kind: probeKindSchema,
  concept: z.string().min(1),
  questionMarkdown: z.string().min(1),
  selectedOptionId: optionIdSchema.nullable(),
  selectedOptionText: z.string().nullable(),
  correctOptionId: optionIdSchema,
  correctOptionText: z.string().min(1),
  isCorrect: z.boolean().nullable(),
  outcome: probeOutcomeSchema,
  explanation: z.string().min(1),
});

export const probeTallySchema = z.object({
  total: z.number().int().nonnegative(),
  attempted: z.number().int().nonnegative(),
  correct: z.number().int().nonnegative(),
  incorrect: z.number().int().nonnegative(),
  dontKnow: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative().optional(),
});

export const briefCalibrationSchema = z.object({
  ratedCount: z.number().int().positive(),
  accurateCount: z.number().int().nonnegative(),
  accuracyRate: z.number().min(0).max(1),
  lower: z.number().min(0).max(1),
  upper: z.number().min(0).max(1),
  topReason: z.string().optional(),
});

export const tutorBriefSchema = z.object({
  reportId: z.string().uuid().optional(),
  results: z.array(probeResultSchema),
  notReachedConcepts: z.array(z.string()),
  core: probeTallySchema,
  retries: probeTallySchema,
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  priorityStepIndex: z.number().int().nonnegative().nullable(),
  generatedAt: z.string().min(1),
  briefVersion: z.literal(6),
  calibration: briefCalibrationSchema.optional(),
  history: z.discriminatedUnion('status', [
    z.object({ status: z.literal('ready'), bullets: z.array(z.string()), generatedAt: z.string(), model: z.string(), promptVersion: z.string() }),
    z.object({ status: z.literal('failed') }),
  ]).optional(),
});

export const workspacePhaseSchema = z.enum(['intake', 'ready', 'complete']);

export const CURRENT_SCHEMA_VERSION = 5;

export const currentWorkspaceSchema = z.object({
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  workspaceId: z.string().uuid(),
  draftId: z.string().uuid(),
  inputHash: z.string(),
  analysisOperation: z.object({ id: z.string().uuid(), startedAt: z.string(), status: z.enum(['generating', 'failed']) }).nullable(),
  submissionId: z.string().uuid().nullable(),
  whiteboardState: z.enum(['none', 'attached', 'omitted']),
  demoProfile: demoProfileSchema,
  questionText: z.string(),
  attachments: z.array(storedAssetSchema),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  phase: workspacePhaseSchema,
  analysis: analysisStoredSchema.nullable(),
  probeSteps: z.array(probeStepSchema),
  cursor: probeCursorSchema.nullable(),
  whiteboardAsset: storedAssetSchema.nullable(),
  brief: tutorBriefSchema.nullable(),
});

export type PrivateProbe = z.infer<typeof privateProbeSchema>;
export type CurrentWorkspace = z.infer<typeof currentWorkspaceSchema>;
export type ProbeCursor = z.infer<typeof probeCursorSchema>;
export type ProbeStep = z.infer<typeof probeStepSchema>;
export type QuestionAnalysisStored = z.infer<typeof analysisStoredSchema>;
