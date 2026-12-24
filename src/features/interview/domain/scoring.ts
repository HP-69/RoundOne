import type { Level, Round } from "@/features/position/catalog";
import { expectedDepth, nextStep, PASSING, solidity, type Asked, type Step } from "@/features/interview/domain/depth";
import {
  VERDICT_BANDS,
  type Difficulty,
  type Evaluation,
  type NextAction,
  type Rubric,
  type VerdictBand,
} from "@/features/interview/schemas";

export const COMPETENCIES = [
  { key: "depthScore", label: "Technical depth" },
  { key: "accuracyScore", label: "Accuracy" },
  { key: "clarityScore", label: "Clarity" },
  { key: "tradeoffsScore", label: "Trade-offs" },
] as const;

const BEHAVIORAL_LABELS: Record<CompetencyKey, string> = {
  depthScore: "Specifics",
  accuracyScore: "Relevance",
  clarityScore: "Clarity",
  tradeoffsScore: "Reflection",
};

/** The same four scores mean different things when the answer is a story, not an explanation. */
export const competenciesFor = (round: Round): { key: CompetencyKey; label: string }[] =>
  COMPETENCIES.map(({ key, label }) => ({ key, label: round === "behavioral" ? BEHAVIORAL_LABELS[key] : label }));

export type CompetencyKey = (typeof COMPETENCIES)[number]["key"];
type Scores = Pick<Rubric, CompetencyKey>;

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const round1 = (value: number) => Math.round(value * 10) / 10;

export const turnAverage = (scores: Scores) => round1(mean(COMPETENCIES.map((c) => scores[c.key])));

export function competencyAverages(evaluations: Scores[]): Record<CompetencyKey, number> {
  return Object.fromEntries(
    COMPETENCIES.map((c) => [c.key, evaluations.length ? round1(mean(evaluations.map((e) => e[c.key]))) : 0]),
  ) as Record<CompetencyKey, number>;
}

export function overallScore(evaluations: Scores[]): number {
  return round1(mean(evaluations.flatMap((e) => COMPETENCIES.map((c) => e[c.key]))));
}

/**
 * The answers that count towards the score. Harder questions are only asked of people who are doing well, so one
 * beyond what the level expects can raise the score for its skill but never lower it.
 */
export function countedEvaluations<T extends Evaluation>(evaluations: T[], level: Level): T[] {
  const isStretch = (e: Evaluation) => e.difficulty > expectedDepth(level);
  return evaluations.filter((e) => {
    if (!isStretch(e)) return true;
    const expected = evaluations.filter((other) => other.skill === e.skill && !isStretch(other));
    return expected.length === 0 || overallScore([e]) >= overallScore(expected);
  });
}

/** Below this average a requirement is a gap, so an answer below it shows no depth either. */
export const GAP_BELOW = 2.5;

/** The hardest question they answered well, or 0 if there was none. */
export const depthReached = (evaluations: Evaluation[]): Difficulty | 0 =>
  evaluations
    .filter((e) => solidity(e) >= PASSING && overallScore([e]) >= GAP_BELOW)
    .reduce<Difficulty | 0>((deepest, e) => (e.difficulty > deepest ? e.difficulty : deepest), 0);

export type Decision = Step | { action: Extract<NextAction, "next_topic" | "finish"> };

/** The only place that chooses what happens after an answer. */
export function decideNextAction(input: {
  /** Answers on the current topic, oldest first, including the one just given. */
  asked: Asked[];
  topicIndex: number;
  topicCount: number;
  skipped?: boolean;
}): Decision {
  // Someone who skipped has said they have nothing to add, so probing further is pointless.
  const step = input.skipped ? null : nextStep(input.asked);
  return step ?? { action: input.topicIndex < input.topicCount - 1 ? "next_topic" : "finish" };
}

export function bandForScore(score: number): VerdictBand {
  if (score >= 4.3) return "Strong Hire";
  if (score >= 3.5) return "Hire";
  if (score >= 2.5) return "Lean No Hire";
  return "No Hire";
}

/** The model may move the band one step from the score's own band, never further. */
export function reconcileBand(score: number, proposed: VerdictBand): VerdictBand {
  const anchor = VERDICT_BANDS.indexOf(bandForScore(score));
  const wanted = VERDICT_BANDS.indexOf(proposed);
  return VERDICT_BANDS[Math.max(anchor - 1, Math.min(anchor + 1, wanted))];
}
