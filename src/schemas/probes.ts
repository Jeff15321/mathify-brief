import { z } from 'zod';
import { OPTION_IDS, PROBE_FEELINGS } from '@/contracts/probes';

export const optionIdSchema = z.enum(OPTION_IDS);
export const probeAnswerSchema = z.union([optionIdSchema, z.enum(['IDK', 'SKIP'])]);
export const probeFeelingSchema = z.enum(PROBE_FEELINGS);

export const answerRequestSchema = z.object({
  probeId: z.string().min(1),
  answer: probeAnswerSchema,
  feeling: probeFeelingSchema.optional(),
  hintOpened: z.boolean().optional(),
  durationMs: z.number().int().nonnegative().max(3_600_000).optional(),
});

// Finishing can record a feeling or opened hint even when the math answer is blank.
export const pendingAnswerSchema = answerRequestSchema.extend({ answer: probeAnswerSchema.nullable() });

export type AnswerRequest = z.infer<typeof answerRequestSchema>;
export type PendingAnswer = z.infer<typeof pendingAnswerSchema>;
