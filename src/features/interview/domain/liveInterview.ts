import type { Level } from "@/features/position/catalog";
import { PASSING, startingDifficulty, type Asked, type Step } from "@/features/interview/domain/depth";
import { decideNextAction } from "@/features/interview/domain/scoring";
import { MAX_CLARIFICATIONS, type Difficulty } from "@/features/interview/schemas";

/** Where a live interview has got to. The same position the turn-based graph keeps. */
export type LiveState = {
  topicIndex: number;
  difficulty: Difficulty;
  clarifications: number;
  introduced: boolean;
  /** Answers on the current topic, oldest first, by the interviewer's first impression. */
  asked: Asked[];
};

/** How the voice model read one reply. Its impression picks the next question and is never shown or scored. */
export type Heard = { kind: "answer" | "clarification" | "skip" | "stop"; solidity: 1 | 2 | 3 };

export type LiveStep =
  | { mode: "opening" | "next_topic" | "clarify"; topicIndex: number; difficulty: Difficulty }
  | { mode: "probe"; topicIndex: number; difficulty: Difficulty; step: Step; from: Difficulty }
  | { mode: "closing" };

/** What an answer was testing, kept with it so that it can be scored after the call. */
export type Tested = { topicIndex: number; difficulty: Difficulty; solidity: 1 | 2 | 3; skipped: boolean };

type Rules = { topicCount: number; level: Level };

/** What happens after a reply. The model reports what it heard; this code decides. */
export function advance(
  state: LiveState,
  heard: Heard,
  { topicCount, level }: Rules,
): { state: LiveState; step: LiveStep; tested: Tested | null } {
  const { topicIndex, difficulty } = state;
  if (heard.kind === "stop") return { state, step: { mode: "closing" }, tested: null };

  if (!state.introduced) {
    const first = startingDifficulty(level, topicIndex);
    return {
      state: { ...state, introduced: true, difficulty: first },
      step: { mode: "opening", topicIndex, difficulty: first },
      tested: null,
    };
  }

  if (heard.kind === "clarification" && state.clarifications < MAX_CLARIFICATIONS) {
    return {
      state: { ...state, clarifications: state.clarifications + 1 },
      step: { mode: "clarify", topicIndex, difficulty },
      tested: null,
    };
  }

  const skipped = heard.kind === "skip";
  const solidity = heard.kind === "answer" ? heard.solidity : 1;
  const asked = [...state.asked, { difficulty, solidity }];
  const tested: Tested = { topicIndex, difficulty, solidity, skipped };
  const decision = decideNextAction({ asked, topicIndex, topicCount, skipped });

  if ("difficulty" in decision) {
    return {
      state: { ...state, asked, clarifications: 0, difficulty: decision.difficulty },
      step: { mode: "probe", topicIndex, difficulty: decision.difficulty, step: decision, from: difficulty },
      tested,
    };
  }
  if (decision.action === "finish") {
    return { state: { ...state, asked, clarifications: 0 }, step: { mode: "closing" }, tested };
  }
  const next = { topicIndex: topicIndex + 1, difficulty: startingDifficulty(level, topicIndex + 1) };
  return {
    state: { ...state, ...next, asked: [], clarifications: 0 },
    step: { mode: "next_topic", ...next },
    tested,
  };
}

/** The question that was due when a call dropped after an answer was saved and before the next one was asked. */
export function stepDue({ topicIndex, difficulty, asked }: LiveState): LiveStep {
  const latest = asked.at(-1);
  if (!latest) return { mode: topicIndex === 0 ? "opening" : "next_topic", topicIndex, difficulty };
  const action = latest.solidity >= PASSING && difficulty > latest.difficulty ? "go_deeper" : "follow_up";
  return { mode: "probe", topicIndex, difficulty, step: { action, difficulty }, from: latest.difficulty };
}

const MINUTES_PER_TOPIC = 6;
const MINUTES_TO_SPARE = 5;
/** A live call costs money for as long as it is open, so it ends by itself. */
export const liveMinutes = (topicCount: number) => topicCount * MINUTES_PER_TOPIC + MINUTES_TO_SPARE;
