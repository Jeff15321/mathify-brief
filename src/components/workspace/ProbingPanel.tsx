import { useEffect, useRef, type ReactNode } from "react";
import { ProbeCard } from "./ProbeCard";
import { LoadingState } from "@/components/shared/LoadingState";
import type { ProbeAnswer, ProbeFeeling, ProbeSelection, PublicProbing } from "@/contracts/probes";

/**
 * The probing column: an optional heading, the current probe card (or a waiting/failed/
 * connecting message) and a submit button that works at any point.
 */
export function ProbingPanel({
  probing,
  selection,
  onSelect,
  feeling,
  onFeelingChange,
  onNext,
  onRetry,
  answering,
  onSubmit,
  submitting, hintOpened, onHintOpened, onVisible,
  heading, submitLabel = "Send to tutor", submittingLabel = "Sending…",
}: {
  probing: PublicProbing;
  selection: ProbeSelection | undefined;
  onSelect: (answer: ProbeSelection | undefined) => void;
  feeling?: ProbeFeeling;
  onFeelingChange: (feeling: ProbeFeeling | undefined) => void;
  onNext: (answer: ProbeAnswer) => void;
  onRetry: () => void;
  answering: boolean;
  onSubmit: () => void;
  submitting: boolean;
  onVisible?: () => void;
  hintOpened?: boolean;
  onHintOpened?: () => void;
  heading?: ReactNode;
  submitLabel?: string;
  submittingLabel?: string;
}) {
  const { current, progress, finished, waitingStatus } = probing;
  const scrollArea = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollArea.current) scrollArea.current.scrollTop = 0;
  }, [current?.id]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {/* m-auto centers the question block both ways but still lets tall content scroll from the top. */}
      <div ref={scrollArea} className="flex min-h-0 flex-1 overflow-y-auto py-1">
        <div className="m-auto flex w-full min-w-0 max-w-2xl flex-col gap-3">
          {heading}
          <div aria-live="polite" aria-atomic="true" className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-sm font-semibold text-muted">
              {progress ? `Question ${progress.stepNumber} of ${progress.totalSteps}` : "You've reached the end of practice."}
            </p>
            {progress?.isEasier && (
              <span className="rounded-full bg-wash px-2 py-0.5 text-sm font-bold text-brand-deep">
                Another example
              </span>
            )}
            {current && <span className="ml-auto min-w-0 max-w-full wrap-anywhere rounded-full bg-fill px-2 py-0.5 text-sm text-ink">{current.concept}</span>}
          </div>

          {current && progress && (
            <ProbeCard
              key={current.id}
              probe={current}
              hintOpened={hintOpened} onHintOpened={onHintOpened} onVisible={onVisible}
              selected={selection}
              onSelect={onSelect}
              feeling={feeling}
              onFeelingChange={onFeelingChange}
              onNext={onNext}
              saving={answering}
              disabled={submitting}
            />
          )}

          {!current && !finished && waitingStatus !== "failed" && (
            <div className="rounded-card border border-line bg-card p-4">
              <LoadingState label="Preparing your next question…" />
            </div>
          )}

          {!current && !finished && waitingStatus === "failed" && (
            <div className="flex flex-col items-start gap-3 rounded-card border border-alert/40 bg-alert-wash p-4 text-sm text-alert">
              <p>We couldn&apos;t load your next question.</p>
              <button
                type="button"
                onClick={onRetry}
                className="rounded-full border border-brand bg-card px-4 py-1.5 text-sm font-bold text-brand-deep hover:bg-wash"
              >
                Try again
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-2xl shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line bg-ground pt-2">
        <p className="text-sm text-muted">Connect any time.</p>
        <button
          type="button"
          onClick={onSubmit}
          disabled={submitting || answering}
          className={`ml-auto min-h-11 max-w-full rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50 ${
            finished
              ? "bg-brand text-card hover:bg-brand-deep"
              : "border border-brand bg-card text-brand-deep hover:bg-wash"
          }`}
        >
          {submitting ? submittingLabel : submitLabel}
        </button>
      </div>
    </div>
  );
}
