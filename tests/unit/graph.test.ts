import { describe, expect, it, vi } from "vitest";
import { RECURSION_LIMIT, runInterviewGraph } from "@/features/interview/graph/interviewGraph";
import { answer, fakeLlm, POSITION, PROFILE, rubric, TOPICS } from "./fixtures";

const context = { position: POSITION };
const answers = (n: number) => Array.from({ length: n }, (_, i) => answer(`answer ${i}`));

describe("interview graph", () => {
  it("plans topics, asks the opening question, then waits for the candidate", async () => {
    const { llm, asked } = fakeLlm([]);
    const state = await runInterviewGraph(llm, context);
    expect(asked).toEqual([{ mode: "opening", topic: "A" }]);
    expect(state.topics).toHaveLength(5);
    expect(state.evaluations).toEqual([]);
    expect(state.report).toBeNull();
  });

  it("walks all five topics and finishes when every answer is deep enough", async () => {
    const { llm, asked } = fakeLlm([3, 4, 5, 3, 4]);
    const state = await runInterviewGraph(llm, { ...context, pendingAnswers: answers(5) });
    expect(asked.map((q) => q.topic)).toEqual(["A", "B", "C", "D", "E"]);
    expect(state.evaluations.map((e) => e.nextAction)).toEqual([
      "next_topic",
      "next_topic",
      "next_topic",
      "next_topic",
      "finish",
    ]);
    expect(state.report).not.toBeNull();
  });

  it("asks at most two follow-ups, then resets the counter on the next topic", async () => {
    const { llm, asked } = fakeLlm([1, 2, 1, 1]);
    const state = await runInterviewGraph(llm, { ...context, pendingAnswers: answers(4) });
    expect(asked).toEqual([
      { mode: "opening", topic: "A" },
      { mode: "follow_up", topic: "A" },
      { mode: "follow_up", topic: "A" },
      { mode: "next_topic", topic: "B" },
      { mode: "follow_up", topic: "B" },
    ]);
    expect(state).toMatchObject({ topicIndex: 1, followUpCount: 1, report: null });
  });

  it("terminates within the recursion limit on the longest possible interview", async () => {
    const { llm } = fakeLlm(Array(15).fill(1));
    const state = await runInterviewGraph(llm, { ...context, pendingAnswers: answers(15) });
    expect(state.evaluations).toHaveLength(15);
    expect(state.report).not.toBeNull();
    expect(RECURSION_LIMIT).toBeGreaterThanOrEqual(32);
  });

  it("resumes from persisted state instead of planning again", async () => {
    const { llm, asked } = fakeLlm([]);
    const opened = await runInterviewGraph(llm, context);
    const planTopics = vi.fn(llm.planTopics);
    const next = fakeLlm([4], { planTopics });
    const state = await runInterviewGraph(next.llm, { ...opened, pendingAnswers: answers(1) });
    expect(planTopics).not.toHaveBeenCalled();
    expect(asked).toHaveLength(1);
    expect(next.asked).toEqual([{ mode: "next_topic", topic: "B" }]);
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
      evaluate: async () => ({ rubric: rubric(4, { evidenceQuote: quotes.shift()! }), model: "fake" }),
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
    expect(asked.at(-1)).toEqual({ mode: "next_topic", topic: "B" });
    expect(state.evaluations[0]).toMatchObject({ depthScore: 1, evidenceQuote: "", nextAction: "next_topic" });
  });

  it("rejects rubric output outside the schema", async () => {
    const { llm } = fakeLlm([7]);
    await expect(runInterviewGraph(llm, { ...context, pendingAnswers: answers(1) })).rejects.toThrow();
  });
});
