import { useEffect, useRef } from 'react';
import { Frown, Meh, Smile } from "lucide-react";
import { MathText } from "@/components/shared/MathText";
import { FEELING_LABELS, NOT_SURE_LABEL, PROBE_FEELINGS, type ProbeAnswer, type ProbeFeeling, type ProbeSelection, type PublicProbe } from "@/contracts/probes";

const faces = { smile: Smile, neutral: Meh, frown: Frown };

/**
 * The selected answer determines the advance action. Feelings are submitted alongside it.
 */
export function ProbeCard({
  probe,
  selected,
  onSelect,
  feeling,
  onFeelingChange,
  onNext,
  hintOpened = false, onHintOpened, onVisible,
  saving = false,
  disabled = false,
}: {
  probe: PublicProbe;
  selected: ProbeSelection | undefined;
  onSelect: (answer: ProbeSelection | undefined) => void;
  feeling?: ProbeFeeling;
  onFeelingChange: (feeling: ProbeFeeling | undefined) => void;
  onNext: (answer: ProbeAnswer) => void;
  onVisible?: () => void;
  hintOpened?: boolean;
  onHintOpened?: () => void;
  saving?: boolean;
  disabled?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!root.current || !onVisible || typeof IntersectionObserver === 'undefined') return;
    let intersects = false; let visible = false;
    const announce = () => { const next = intersects && document.visibilityState === 'visible'; if (next && !visible) onVisible(); visible = next; };
    const observer = new IntersectionObserver(entries => { intersects = entries.some(e => e.isIntersecting && e.intersectionRatio >= 0.1); announce(); }, { threshold: 0.1 });
    observer.observe(root.current); document.addEventListener('visibilitychange', announce);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', announce); };
  }, [onVisible, probe.id]);
  const choices: { id: ProbeSelection; textMarkdown: string }[] = [
    ...probe.options,
    { id: "IDK", textMarkdown: NOT_SURE_LABEL },
  ];

  return (
    <div ref={root} className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-card p-4">
      <MathText text={probe.questionMarkdown} className="min-w-0 overflow-x-auto wrap-anywhere text-lg leading-relaxed text-ink" />
      <div className="flex flex-col gap-1.5">
        {choices.map((choice) => (
          <label
            key={choice.id}
            className={`flex min-h-11 cursor-pointer items-start gap-2 rounded-panel border px-3 py-2 text-base ${
              selected === choice.id
                ? "border-brand bg-wash"
                : "border-line hover:bg-fill"
            }`}
          >
            <input
              type="radio"
              disabled={saving || disabled}
              name={probe.id}
              value={choice.id}
              checked={selected === choice.id}
              onChange={() => onSelect(choice.id)}
              className="mt-1 shrink-0 accent-brand"
            />
            <MathText text={choice.textMarkdown} className="min-w-0 overflow-x-auto wrap-anywhere" />
          </label>
        ))}
      </div>
      {(probe.hint || selected) && <div className="flex flex-wrap items-center gap-2 text-sm">
        {probe.hint && (hintOpened
          ? <div className="min-w-0 max-w-full rounded bg-wash p-3"><span className="font-bold text-brand-deep">Hint: </span><MathText text={probe.hint} className="overflow-x-auto wrap-anywhere" /></div>
          : <button type="button" disabled={saving || disabled} onClick={onHintOpened} className="text-brand-deep underline">Show a hint</button>)}
        {selected && <button type="button" disabled={saving || disabled} onClick={() => onSelect(undefined)} className="ml-auto text-muted underline">Clear answer</button>}
      </div>}
      <div className="flex flex-wrap items-end justify-between gap-2 border-t border-line pt-3">
        <fieldset disabled={saving || disabled} className="min-w-0">
          <legend className="mb-1 text-sm font-semibold text-ink">
            How did this question feel? <span className="font-normal text-muted">(optional)</span>
          </legend>
          <div className="flex flex-wrap gap-1">
            {PROBE_FEELINGS.map(value => {
              const Icon = faces[value];
              const pressed = value === feeling;
              return (
                <button key={value} type="button" aria-pressed={pressed}
                  onClick={() => onFeelingChange(pressed ? undefined : value)}
                  className="inline-flex min-h-11 items-center gap-1 rounded-panel border border-line px-1.5 text-sm text-ink hover:bg-fill aria-pressed:border-brand aria-pressed:bg-wash aria-pressed:font-bold aria-pressed:text-brand-deep disabled:opacity-50">
                  <Icon size={18} aria-hidden="true" />{FEELING_LABELS[value]}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          {saving && <span role="status" className="text-sm text-muted">Saving…</span>}
          <button
            type="button"
            onClick={() => onNext(selected ?? "SKIP")}
            disabled={saving || disabled}
            className={`min-h-11 min-w-16 rounded-full border px-3 py-2 text-sm font-bold disabled:opacity-50 ${
              selected ? "border-transparent bg-brand text-card hover:bg-brand-deep" : "border-connector text-brand-deep hover:bg-wash"
            }`}
          >
            {selected ? "Next" : "Skip"}
          </button>
        </div>
      </div>
    </div>
  );
}
