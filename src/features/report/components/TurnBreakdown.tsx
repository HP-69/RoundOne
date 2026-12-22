import { locateQuote } from "@/shared/lib/evidence";
import type { NextAction } from "@/features/interview/schemas";
import type { Turn } from "@/features/report/domain/turns";
import type { Level, Round } from "@/features/position/catalog";
import { depthLadder } from "@/features/interview/domain/depth";
import { competenciesFor, countedEvaluations } from "@/features/interview/domain/scoring";

const NEXT_LABEL: Record<NextAction, string | null> = {
  follow_up: "Led to a follow-up",
  go_deeper: "Led to a harder question",
  next_topic: null,
  finish: null,
};

export function TurnBreakdown({ turns, round, level }: { turns: Turn[]; round: Round; level: Level }) {
  const ladder = depthLadder(round);
  const evaluations = turns.map((t) => t.evaluation);
  const counted = new Set(countedEvaluations(evaluations, level));
  return (
    <ol className="space-y-5">
      {turns.map(({ question, answer, evaluation }, i) => (
        <li
          key={answer.id}
          id={`answer-${i + 1}`}
          className="scroll-mt-6 rounded-2xl border border-line bg-surface p-5 sm:p-7"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span className="font-semibold text-pine">Q{i + 1}</span>
            <span>{evaluation.topic}</span>
            <span className="rounded-md bg-line px-2 py-0.5">{ladder[evaluation.difficulty].label}</span>
            {!counted.has(evaluation) && <span>Stretch question, left out of your score</span>}
            {NEXT_LABEL[evaluation.nextAction] && (
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-amber-900">
                {NEXT_LABEL[evaluation.nextAction]}
              </span>
            )}
          </div>
          <h3 className="mt-2 max-w-3xl font-display text-xl leading-snug font-semibold">{question}</h3>

          <div className="mt-5 grid gap-x-10 gap-y-6 lg:grid-cols-[1fr_17rem]">
            <div>
              <p className="leading-relaxed break-words whitespace-pre-line">
                {answer.skipped ? (
                  <span className="text-muted italic">You skipped this question.</span>
                ) : (
                  <HighlightedAnswer answer={answer.content} quote={evaluation.evidenceQuote} />
                )}
              </p>
              {!evaluation.evidenceQuote && !answer.skipped && (
                <p className="mt-2 text-sm text-muted">The evaluator cited no specific passage.</p>
              )}
              <p className="mt-5 border-t border-line pt-4 leading-relaxed">
                <strong>Coaching: </strong>
                {evaluation.feedback}
              </p>
              {evaluation.strongerAnswer && (
                <p className="mt-3 leading-relaxed">
                  <strong>A stronger answer: </strong>
                  {evaluation.strongerAnswer}
                </p>
              )}
            </div>
            <dl className="space-y-2.5 self-start">
              {competenciesFor(round).map(({ key, label }) => (
                <ScorePill key={key} label={label} score={evaluation[key]} />
              ))}
            </dl>
          </div>
        </li>
      ))}
    </ol>
  );
}

function HighlightedAnswer({ answer, quote }: { answer: string; quote: string }) {
  const span = locateQuote(answer, quote);
  if (!span) return answer;
  return (
    <>
      {answer.slice(0, span.start)}
      <mark className="marker">{span.text}</mark>
      {answer.slice(span.end)}
    </>
  );
}

function ScorePill({ label, score }: { label: string; score: number }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <dt>{label}</dt>
      <dd className="flex items-center gap-2.5">
        <span className="flex gap-0.5" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={`h-3.5 w-3 rounded-[3px] ${n <= score ? "bg-pine" : "bg-line"}`} />
          ))}
        </span>
        <span className="w-6 text-right font-semibold tabular-nums">
          {score}
          <span className="sr-only"> out of 5</span>
        </span>
      </dd>
    </div>
  );
}
