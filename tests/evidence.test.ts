import { expect, it } from 'vitest';
import { setupWorkspace } from './helpers';
import { submitBrief } from '@/server/brief/service';
import { answerCurrentProbe, generateNextProbePair } from '@/server/workspace/probes';
import { evidenceConfidence, evidenceSummary, suggestedStart } from '@/components/brief/evidence';
it('partial success states coverage without asserting all planned checks were correct', async () => {
  const { stores, cleanup } = await setupWorkspace('partial-evidence');
  try {
    const brief = await submitBrief({ whiteboardPng: null, pending: { probeId: 's1-main', answer: 'B', hintOpened: true } }, stores);
    expect(evidenceSummary(brief)).toMatchObject({ coverage: '1 of 3 core practice questions answered', complete: false, notReached: 2, hintsOpened: 1 });
    expect(suggestedStart(brief).reason).toContain('coverage is incomplete');
    expect(suggestedStart(brief).title).toContain('Check');
  } finally { await cleanup(); }
});
it('keeps simpler success beside the missed main and explains the selection rule', async () => {
  const { stores, cleanup } = await setupWorkspace('retry-evidence');
  try {
    await answerCurrentProbe({ probeId: 's1-main', answer: 'A' }, stores);
    const brief = await submitBrief({ whiteboardPng: null, pending: { probeId: 's1-easier', answer: 'B' } }, stores);
    const start = suggestedStart(brief);
    expect(start.title).toContain('Build on the simpler');
    expect(start.reason).toContain('answered this core question incorrectly');
    expect(start.retry?.outcome).toBe('correct');
    expect(start.observation?.selectedOptionId).toBe('A');
  } finally { await cleanup(); }
});
it('distinguishes no evidence from complete correct coverage', async () => {
  for (const complete of [false, true]) {
    const { stores, cleanup } = await setupWorkspace('complete-evidence');
    try {
      if (complete) for (const [index, answer] of (['B', 'C', 'B'] as const).entries()) {
        await generateNextProbePair(stores); await answerCurrentProbe({ probeId: `s${index + 1}-main`, answer }, stores);
      }
      const brief = await submitBrief({ whiteboardPng: null }, stores);
      expect(evidenceSummary(brief).complete).toBe(complete);
      expect(evidenceConfidence(brief).tier).toBe(complete ? 'strong' : 'limited');
      expect(suggestedStart(brief).reason).toContain(complete ? 'does not establish mastery' : 'Understanding is still unknown');
    } finally { await cleanup(); }
  }
});

it('discounts hint-assisted and rapid responses in statistical confidence', async () => {
  const { stores, cleanup } = await setupWorkspace('hint-rapid-confidence');
  try {
    await answerCurrentProbe({ probeId: 's1-main', answer: 'B', hintOpened: true, durationMs: 8000 }, stores);
    await generateNextProbePair(stores);
    await answerCurrentProbe({ probeId: 's2-main', answer: 'C', hintOpened: false, durationMs: 1200 }, stores);
    const brief = await submitBrief({ whiteboardPng: null }, stores);
    const stats = evidenceConfidence(brief);
    expect(stats.tier).toBe('partial');
    expect(stats.rapidResponses).toBe(1);
    expect(stats.posteriorRange).not.toBeNull();
    expect(stats.guessAdjustedPercent).toBe(100);
  } finally { await cleanup(); }
});

it('keeps explicit feelings and skip timing separate from evidence about math answers', async () => {
  const { stores, cleanup } = await setupWorkspace('skip-feeling-confidence');
  try {
    await answerCurrentProbe({ probeId: 's1-main', answer: 'SKIP', feeling: 'frown', durationMs: 700 }, stores);
    await generateNextProbePair(stores);
    const brief = await submitBrief({ whiteboardPng: null, pending: { probeId: 's2-main', answer: null, feeling: 'neutral', durationMs: 900 } }, stores);
    expect(brief.results.map(({ outcome, feeling, durationMs }) => ({ outcome, feeling, durationMs }))).toEqual([
      { outcome: 'skipped', feeling: 'frown', durationMs: 700 },
      { outcome: 'unanswered', feeling: 'neutral', durationMs: 900 },
    ]);
    expect(brief.core).toMatchObject({ attempted: 0, incorrect: 0, skipped: 1 });
    expect(evidenceSummary(brief)).toMatchObject({ feelings: '1 “Okay” · 1 “Not great”', rapidResponses: 0 });
    expect(evidenceConfidence(brief)).toMatchObject({ tier: 'limited', posteriorRange: null, rapidResponses: 0 });
  } finally { await cleanup(); }
});
