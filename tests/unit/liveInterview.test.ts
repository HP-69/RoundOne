import { describe, expect, it } from "vitest";
import { advance, stepDue, type Heard, type LiveState } from "@/features/interview/domain/liveInterview";

const rules = { topicCount: 2, level: "mid" } as const;
const start: LiveState = { topicIndex: 0, difficulty: 1, clarifications: 0, introduced: true, asked: [] };
const answer = (solidity: Heard["solidity"]): Heard => ({ kind: "answer", solidity });

/** Plays replies in order and returns the path taken. */
function play(replies: Heard[], state = start) {
  const path: string[] = [];
  for (const heard of replies) {
    const result = advance(state, heard, rules);
    state = result.state;
    const { step } = result;
    path.push(step.mode === "probe" ? `${step.step.action}@${step.difficulty}` : step.mode);
  }
  return { path, state };
}

describe("routing a live interview", () => {
  it("never tests the introduction", () => {
    const { state, step, tested } = advance({ ...start, introduced: false }, answer(3), rules);
    expect(step.mode).toBe("opening");
    expect(state.introduced).toBe(true);
    expect(tested).toBeNull();
  });

  it("climbs the ladder on good answers, then moves on, then finishes", () => {
    const { path } = play([answer(3), answer(3), answer(3), answer(3), answer(3)]);
    expect(path).toEqual(["go_deeper@2", "go_deeper@3", "next_topic", "go_deeper@3", "closing"]);
  });

  it("gives thin answers a second chance and missing ones an easier way in", () => {
    expect(play([answer(2), answer(2)]).path).toEqual(["follow_up@1", "next_topic"]);
    expect(play([answer(1)], { ...start, difficulty: 2 }).path).toEqual(["follow_up@1"]);
  });

  it("rewords a question twice without testing it, then counts the reply", () => {
    const ask: Heard = { kind: "clarification", solidity: 2 };
    const first = advance(start, ask, rules);
    expect(first).toMatchObject({ step: { mode: "clarify" }, tested: null });
    const third = advance({ ...start, clarifications: 2 }, ask, rules);
    expect(third.tested).toMatchObject({ solidity: 1, skipped: false });
  });

  it("moves on after a skip, and ends when asked to without testing the request", () => {
    expect(advance(start, { kind: "skip", solidity: 2 }, rules)).toMatchObject({
      step: { mode: "next_topic", topicIndex: 1 },
      tested: { skipped: true, solidity: 1 },
    });
    expect(advance(start, { kind: "stop", solidity: 2 }, rules)).toMatchObject({
      step: { mode: "closing" },
      tested: null,
    });
  });

  it("knows which question was due when a call drops", () => {
    expect(stepDue(start).mode).toBe("opening");
    expect(stepDue({ ...start, topicIndex: 1 }).mode).toBe("next_topic");
    expect(stepDue({ ...start, difficulty: 2, asked: [{ difficulty: 1, solidity: 3 }] })).toMatchObject({
      mode: "probe",
      step: { action: "go_deeper", difficulty: 2 },
    });
  });
});
