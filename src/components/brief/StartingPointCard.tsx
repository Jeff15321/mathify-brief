import type { ProbeOutcome, ProbeResult, TutorBrief } from '@/contracts/brief';
import { NOT_SURE_LABEL } from '@/contracts/probes';
import { practiceCheckIn, suggestedStart } from './evidence';
import { MathText } from '@/components/shared/MathText';
const RESPONSE: Record<ProbeOutcome, string> = {
  correct: 'Correct response', incorrect: 'Incorrect response', dont_know: 'Self-reported uncertainty',
  skipped: 'Skipped', unanswered: 'Unanswered',
};
function ResponseObservation({ result }: { result: ProbeResult }) {
  const selected = result.outcome === 'dont_know' ? NOT_SURE_LABEL : result.selectedOptionText ?? RESPONSE[result.outcome];
  return <div className="space-y-1 rounded-panel bg-card p-3 text-sm">
    <MathText text={result.questionMarkdown} />
    <div><span className="text-muted">Student: </span><MathText text={selected} className="inline-block font-bold" /></div>
    <div className="text-sm text-muted">{RESPONSE[result.outcome]}{result.hintOpened === true ? ' · Hint opened' : ''}</div>
  </div>;
}
const RETRY = { correct: 'Simpler follow-up: correct', incorrect: 'Simpler follow-up: incorrect', dont_know: `Follow-up answer was “${NOT_SURE_LABEL}”`, skipped: 'Follow-up skipped', unanswered: 'Simpler follow-up: unanswered' };
export function StartingPointCard({ brief }: { brief: TutorBrief }) {
  const start = suggestedStart(brief);
  return <section aria-labelledby="suggested-start-title" className="rounded-card border border-pale bg-wash p-4 space-y-3 sm:p-6">
    <h2 id="suggested-start-title" className="text-sm font-semibold text-brand-deep">Suggested start</h2>
    <p className="text-xl font-bold text-ink">{start.title}</p>
    <p className="text-sm text-ink">{practiceCheckIn(brief.results) ?? start.move}</p>
    <p className="text-sm text-muted">{start.reason}</p>
    {start.observation && <ResponseObservation result={start.observation} />}
    {start.observation && <p className="text-sm font-bold text-ink">{start.retry ? RETRY[start.retry.outcome] : 'No simpler follow-up recorded'}</p>}
  </section>;
}
