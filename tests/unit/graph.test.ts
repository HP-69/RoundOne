import { describe, expect, it, vi } from "vitest";
import { MAX_TOPICS } from "@/features/interview/schemas";
import { runInterviewGraph } from "@/features/interview/graph/interviewGraph";
import { answer, fakeLlm, POSITION, PROFILE, rubric, TOPICS } from "./fixtures";

/** Past the introduction, which has tests of its own. */
const context = { position: POSITION, introduced: true };
const answers = (n: number) => Array.from({ length: n }, (_, i) => answer(`answer ${i}`));

describe("interview graph", () => {
  it("opens with an introduction that is heard but not scored", async () => {
    const { llm, asked } = fakeLlm([]);
    const opened = await runInterviewGraph(llm, { position: POSITION });
    expect(asked).toEqual([]);
    expect(opened.topics).toHaveLength(5);
    expect(opened.transcript[0].content).toMatch(/Backend Engineer role at Acme[\s\S]*about yourself/);

    const state = await runInterviewGraph(llm, { ...opened, pendingAnswers: [answer("I run payments", 2000, 500)] });
    expect(asked).toEqual([{ mode: "opening", topic: "A", difficulty: 1 }]);
    expect(state).toMatchObject({ introduced: true, evaluations: [], report: null });
    expect(state.transcript.map((l) => l.role)).toEqual(["AI", "CANDIDATE", "AI"]);
    expect(state.telemetry).toHaveLength(1);
  });

  it("asks harder questions while answers are good, then moves on", async () => {
    const { llm, asked } = fakeLlm([3, 4, 5, 3, 4]);
    const state = await runInterviewGraph(llm, { ...context, pendingAnswers: answers(5) });
    expect(asked).toEqual([
      { mode: "opening", topic: "A", difficulty: 1 },
      { mode: "go_deeper", topic: "A", difficulty: 2 },
      { mode: "go_deeper", topic: "A", difficulty: 3 },
      { mode: "next_topic", topic: "B", difficulty: 2 },
      { mode: "go_deeper", topic: "B", difficulty: 3 },
      { mode: "next_topic", topic: "C", difficulty: 2 },
    ]);
    expect(state.evaluations.map((e) => e.difficulty)).toEqual([1, 2, 3, 2, 3]);
  });

  it("does not go deeper on a detailed answer that is wrong", async () => {
    const wrong = rubric(5, { accuracyScore: 1 });
    const { llm, asked } = fakeLlm([], {
      evaluate: async () => ({ clarification: false, rubric: wrong, model: "fake" }),
    });
    await runInterviewGraph(llm, { ...context, pendingAnswers: answers(1) });
    expect(asked.at(-1)).toEqual({ mode: "follow_up", topic: "A", difficulty: 1 });
  });

  it("eases off when answers are missing, and finishes after the last topic", async () => {
    const { llm, asked } = fakeLlm([1, 1, 1, 1, 1], { planTopics: async () => TOPICS.slice(0, 2) });
    const state = await runInterviewGraph(llm, { ...context, topicCount: 2, pendingAnswers: answers(5) });
    expect(asked.map((q) => [q.topic, q.difficulty])).toEqual([
      ["A", 1],
      ["A", 1],
      ["B", 2],
      ["B", 1],
      ["B", 1],
    ]);
    expect(state.report).not.toBeNull();
  });

  it("rewords a question on request without scoring, but not forever", async () => {
    const evaluate = async () => ({ clarification: true, rubric: rubric(1), model: "fake" });
    const { llm, asked } = fakeLlm([], { evaluate });
    const state = await runInterviewGraph(llm, { ...context, pendingAnswers: answers(3) });
    expect(asked.map((q) => q.mode)).toEqual(["opening", "clarify", "clarify", "follow_up"]);
    expect(state.evaluations).toHaveLength(1);
    expect(state).toMatchObject({ clarifications: 0, followUpCount: 1 });
  });

  it("uses the evaluator's own follow-up instead of a second model call", async () => {
    const evaluate = vi.fn(async () => ({
      clarification: false,
      rubric: rubric(4),
      model: "fake",
      acknowledgement: "Thank you, the retry key helps.",
      followUp: "What if it expires?",
    }));
    const { llm, asked } = fakeLlm([], { evaluate });
    const state = await runInterviewGraph(llm, { ...context, pendingAnswers: answers(1) });
    expect(asked.map((q) => q.mode)).toEqual(["opening"]);
    expect(state.transcript.at(-1)?.content).toBe("Thank you, the retry key helps. What if it expires?");
    expect(evaluate).toHaveBeenCalledWith(
      expect.objectContaining({
        difficulty: 1,
        followUps: {
          missing: { action: "follow_up", difficulty: 1 },
          thin: { action: "follow_up", difficulty: 1 },
          good: { action: "go_deeper", difficulty: 2 },
        },
      }),
    );
  });

  it("moves on with the prepared question, unless it was written for another topic", async () => {
    const skip = [{ ...answer("(Skipped)"), skipped: true }];
    const opened = await runInterviewGraph(fakeLlm([]).llm, context);
    const prepared = { topicIndex: 1, difficulty: 2 as const, question: "Ready?" };

    const ready = fakeLlm([]);
    const state = await runInterviewGraph(ready.llm, { ...opened, prepared, pendingAnswers: skip });
    expect(ready.asked).toEqual([]);
    expect(state).toMatchObject({ topicIndex: 1, difficulty: 2 });
    expect(state.transcript.at(-1)?.content).toBe("No problem at all. Ready?");

    const stale = fakeLlm([]);
    await runInterviewGraph(stale.llm, { ...opened, prepared: { ...prepared, topicIndex: 2 }, pendingAnswers: skip });
    expect(stale.asked).toMatchObject([{ mode: "next_topic", topic: "B" }]);
  });

  it("terminates within the recursion limit on the longest possible interview", async () => {
    let turn = 0;
    // Every question is reworded twice, and every answer is good enough for the longest route.
    const evaluate = async () => ({ clarification: turn++ % 3 < 2, rubric: rubric(3), model: "fake" });
    const planTopics = async () => Array.from({ length: MAX_TOPICS }, () => TOPICS[0]);
    const { llm } = fakeLlm([], { evaluate, planTopics });
    const position = { ...POSITION, level: "junior" as const };
    const state = await runInterviewGraph(llm, { position, topicCount: MAX_TOPICS, pendingAnswers: answers(64) });
    expect(state.evaluations).toHaveLength(21);
    expect(state.report).not.toBeNull();
  });

  it("resumes from persisted state instead of planning again", async () => {
    const { llm, asked } = fakeLlm([]);
    const opened = await runInterviewGraph(llm, context);
    const planTopics = vi.fn(llm.planTopics);
    const next = fakeLlm([4], { planTopics });
    const state = await runInterviewGraph(next.llm, { ...opened, pendingAnswers: answers(1) });
    expect(planTopics).not.toHaveBeenCalled();
    expect(asked).toHaveLength(1);
    expect(next.asked).toEqual([{ mode: "go_deeper", topic: "A", difficulty: 2 }]);
    expect(state.transcript.map((l) => l.role)).toEqual(["AI", "CANDIDATE", "AI"]);
  });

  it("goes straight to the report when the candidate ends early", async () => {
    const first = await runInterviewGraph(fakeLlm([4]).llm, { ...context, pendingAnswers: answers(1) });
    const { llm, asked } = fakeLlm([]);
    const state = await runInterviewGraph(llm, { ...first, endRequested: true });
    expect(asked).toEqual([]);
    expect(state.evaluations).toHaveLength(1);
    expect(state.report?.overallScore).toBe(3.3);
  });

  it("keeps quotes the candidate said and drops ones they did not", async () => {
    const quotes = ["we STORE it, under a key", "I invented Postgres"];
    const { llm } = fakeLlm([], {
      evaluate: async () => ({
        clarification: false,
        rubric: rubric(4, { evidenceQuote: quotes.shift()! }),
        model: "fake",
      }),
    });
    const said = "Well, we store it under a key.";
    const state = await runInterviewGraph(llm, { ...context, pendingAnswers: [answer(said), answer(said)] });
    expect(state.evaluations.map((e) => e.evidenceQuote)).toEqual(["we store it under a key", ""]);
  });

  it("analyses the posting, then ties every planned topic to a requirement in it", async () => {
    const analyseRole = vi.fn(async () => PROFILE);
    const { llm } = fakeLlm([], {
      analyseRole,
      planTopics: async () =>
        TOPICS.map((t, i) => ({ ...t, skill: ["kafka streams", "Go", "GraphQL", "Go", "Kafka"][i] })),
    });
    const state = await runInterviewGraph(llm, {
      position: { ...POSITION, jobDescription: "Kafka and Go. GraphQL is a plus." },
    });
    expect(analyseRole).toHaveBeenCalledOnce();
    expect(state.topics.map((t) => t.skill)).toEqual(["Kafka", "Go", "GraphQL", "Go", "Kafka"]);
  });

  it("does not spend a model call on analysing a listed title", async () => {
    const analyseRole = vi.fn(async () => PROFILE);
    await runInterviewGraph(fakeLlm([], { analyseRole }).llm, context);
    expect(analyseRole).not.toHaveBeenCalled();
  });

  it("scores a skipped question without a model call and never follows up on it", async () => {
    const evaluate = vi.fn();
    const { llm, asked } = fakeLlm([], { evaluate });
    const state = await runInterviewGraph(llm, {
      ...context,
      pendingAnswers: [{ ...answer("(Skipped)"), skipped: true }],
    });
    expect(evaluate).not.toHaveBeenCalled();
    expect(asked.at(-1)).toEqual({ mode: "next_topic", topic: "B", difficulty: 2 });
    expect(state.evaluations[0]).toMatchObject({ depthScore: 1, evidenceQuote: "", nextAction: "next_topic" });
  });

  it("rejects rubric output outside the schema", async () => {
    const { llm } = fakeLlm([7]);
    await expect(runInterviewGraph(llm, { ...context, pendingAnswers: answers(1) })).rejects.toThrow();
  });
});
