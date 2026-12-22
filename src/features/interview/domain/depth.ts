import type { Level, Round } from "@/features/position/catalog";
import { MAX_FOLLOW_UPS, type Difficulty } from "@/features/interview/schemas";

/** An answer with this depth score or better counts as passing the question it answers. */
export const PASSING_DEPTH = 3;

type Rung = { label: string; asks: string };

const TECHNICAL: Record<Difficulty, Rung> = {
  1: { label: "Foundations", asks: "the core idea in plain words: what it is, why it exists and when it is used" },
  2: { label: "Applied", asks: "a realistic situation from this job: what they would do, and why" },
  3: {
    label: "Advanced",
    asks: "what experienced people know: internals, failure modes, scale, and choosing between real alternatives",
  },
};

const ALGORITHMS: Record<Difficulty, Rung> = {
  1: { label: "Foundations", asks: "the idea behind the technique and when it fits" },
  2: { label: "Applied", asks: "one concrete problem solved out loud, with its complexity" },
  3: { label: "Advanced", asks: "hard edge cases, a tighter constraint, or a better bound on the same problem" },
};

const BEHAVIORAL: Record<Difficulty, Rung> = {
  1: { label: "Example", asks: "one real situation, told simply" },
  2: { label: "Own role", asks: "what they personally did, what was hard about it and why they chose it" },
  3: { label: "Reflection", asks: "the result, what they would do differently, and how it applies to this job" },
};

/** The three rungs every topic climbs. What a rung means depends on the round. */
export const depthLadder = (round: Round): Record<Difficulty, Rung> =>
  round === "behavioral" ? BEHAVIORAL : round === "algorithms" ? ALGORITHMS : TECHNICAL;

/** The interview starts with the basics. After that, only juniors start every topic there. */
export const startingDifficulty = (level: Level, topicIndex: number): Difficulty =>
  topicIndex === 0 || level === "junior" ? 1 : 2;

export type Asked = { difficulty: Difficulty; depthScore: number };
export type Step = { action: "follow_up" | "go_deeper"; difficulty: Difficulty };

/**
 * Finds the edge of what someone knows. `asked` holds the answers on the current topic, oldest first.
 * A good answer earns a harder question. A thin one gets a second chance, and a missing one an easier way in.
 * Null when the topic has nothing more to tell us.
 */
export function nextStep(asked: Asked[]): Step | null {
  const latest = asked.at(-1);
  if (!latest || asked.length > MAX_FOLLOW_UPS) return null;
  const { difficulty, depthScore } = latest;
  const triedAt = (d: number) => asked.filter((a) => a.difficulty === d).length;

  if (depthScore >= PASSING_DEPTH) {
    const canClimb = difficulty < 3 && triedAt(difficulty + 1) === 0;
    return canClimb ? { action: "go_deeper", difficulty: (difficulty + 1) as Difficulty } : null;
  }
  const canStepDown = difficulty > 1 && triedAt(difficulty - 1) === 0;
  const stepDown: Step = { action: "follow_up", difficulty: (difficulty - 1) as Difficulty };
  if (depthScore === 1 && canStepDown) return stepDown;
  if (triedAt(difficulty) === 1) return { action: "follow_up", difficulty };
  return canStepDown ? stepDown : null;
}

/** How deep someone at this level is expected to go. Anything past it is a stretch. */
export const expectedDepth = (level: Level): Difficulty => (level === "junior" ? 1 : level === "mid" ? 2 : 3);

/** The hardest question they answered well, or 0 if there was none. */
export const depthReached = (answers: Asked[]): Difficulty | 0 =>
  answers.reduce<Difficulty | 0>(
    (deepest, a) => (a.depthScore >= PASSING_DEPTH && a.difficulty > deepest ? a.difficulty : deepest),
    0,
  );
