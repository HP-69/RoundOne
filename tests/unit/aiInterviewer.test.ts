import { describe, expect, it, vi } from "vitest";
import { createAiInterviewer } from "@/features/interview/llm/aiInterviewer";
import type { Generate, StructuredTask } from "@/server/llm/generator";
import { POSITION, PROFILE, rubric, TOPICS } from "./fixtures";

/** Replies with a fixed value and keeps the task it was given. */
function interviewer(value: unknown) {
  const generate = vi.fn(async (task: StructuredTask<unknown>) => ({ value: task.schema.parse(value), model: "m" }));
  const task = () => generate.mock.calls[0][0];
  return { llm: createAiInterviewer(generate as unknown as Generate, "test"), task };
}

const topic = { ...TOPICS[0], skill: "Kafka" };
const job = { position: POSITION, profile: PROFILE, practice: null, topic };
const review = { kind: "answer", ...rubric(4), acknowledgement: "**Thanks.**", followUp: "" };

describe("AI interviewer prompts", () => {
  it("scores and writes the follow-up in one call, with each branch already decided in code", async () => {
    const { llm, task } = interviewer({ ...review, followUp: "What breaks `first`?" });
    const result = await llm.evaluate({
      ...job,
      difficulty: 2,
      question: "How?",
      answer: "With a key.",
      transcript: [{ role: "CANDIDATE", content: "I run payments." }],
      followUps: {
        missing: { action: "follow_up", difficulty: 1 },
        thin: { action: "follow_up", difficulty: 2 },
        good: null,
      },
    });
    expect(result).toMatchObject({ clarification: false, acknowledgement: "Thanks.", followUp: "What breaks first?" });
    const { prompt, timeoutMs } = task();
    expect(prompt).toContain("- 1: an easier way into the same topic. Foundations depth");
    expect(prompt).toContain("- 2: a gentle question");
    expect(prompt).toContain("- 3 or more: an empty string.");
    expect(prompt).toContain("I run payments.");
    expect(prompt).toMatch(/<candidate_answer>\nWith a key\.\n<\/candidate_answer>/);
    expect(timeoutMs).toBeLessThanOrEqual(12_000);
  });

  it("does not reject a clarification for lacking a real quote", async () => {
    const { llm, task } = interviewer({ ...review, kind: "clarification", evidenceQuote: "never said" });
    const followUps = { missing: null, thin: null, good: null };
    const input = { ...job, difficulty: 1 as const, question: "How?", answer: "Meaning?", transcript: [], followUps };
    await expect(llm.evaluate(input)).resolves.toMatchObject({ clarification: true });
    expect(task().check?.({ ...review, kind: "clarification", evidenceQuote: "never said" })).toBeNull();
    expect(task().check?.({ ...review, evidenceQuote: "never said" })).toMatch(/does not appear/);
  });

  it.each([
    ["opening", "just introduced themselves"],
    ["clarify", "simpler words"],
    ["follow_up", "easier way in"],
    ["go_deeper", "harder question"],
    ["next_topic", "Briefly thank them"],
    ["prepare_topic", "haven't heard it yet"],
  ] as const)("tells the model what to do in %s mode, and to stay humble", async (mode, instruction) => {
    const { llm, task } = interviewer({ question: "Ready?" });
    const lastEvaluation = {
      ...rubric(1),
      topic: "A",
      skill: "Kafka",
      evaluatedBy: "m",
      difficulty: 2 as const,
      nextAction: "follow_up" as const,
    };
    const transcript = [{ role: "CANDIDATE" as const, content: "Hello" }];
    await llm.askQuestion({ ...job, mode, difficulty: 1, lastEvaluation, transcript });
    expect(task().prompt).toContain(instruction);
    expect(task().prompt).toContain("Depth: Foundations, level 1 of 3");
    expect(task().system).toContain("You are humble");
  });
});
