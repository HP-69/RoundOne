import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createScriptedLlm } from "@/features/interview/llm/scripted";
import { startRequestSchema, type SessionView } from "@/features/interview/schemas";
import {
  deleteSession,
  getSession,
  listSessions,
  practiseAgain,
  prepareNextQuestion,
  startInterview,
  takeTurn,
} from "@/features/interview/server/service";
import { db } from "@/server/db/client";

const llm = createScriptedLlm();
const POSTING = "Must have: Kafka and Go.\nNice to have: GraphQL";
const input = (extra = {}) =>
  startRequestSchema.parse({
    title: "Payments Engineer",
    level: "mid",
    round: "technical",
    topicCount: 3,
    jobDescription: POSTING,
    ...extra,
  });
const introduce = (visitor: string) => startInterview(input(), visitor, llm);
/** An interview that has reached its first scored question. */
const start = async (visitor: string) => skip(await introduce(visitor), visitor);
const questionId = (session: SessionView) => session.messages.at(-1)!.id;
const skip = (session: SessionView, visitor: string) =>
  takeTurn({ action: "skip", sessionId: session.id, questionId: questionId(session) }, visitor, llm);

async function finish(session: SessionView, visitor: string) {
  while (session.status === "IN_PROGRESS") session = await skip(session, visitor);
  return session;
}

afterAll(() => db().$disconnect());

describe("interview service", () => {
  it("builds the interview from the posting and saves it", async () => {
    const visitor = randomUUID();
    const session = await start(visitor);
    expect(session.topics.map((t) => t.skill)).toEqual(["Kafka", "Go", "GraphQL"]);
    expect(session.roleProfile.requirements[0].jobQuote).toContain("Kafka and Go");
    await expect(getSession(session.id, visitor)).resolves.toEqual(session);
    expect(JSON.stringify(session)).not.toContain("jobDescription");
  });

  it("hears the introduction and rewords a question without scoring either", async () => {
    const visitor = randomUUID();
    const reply = (session: SessionView, answer: string) =>
      takeTurn({ action: "answer", sessionId: session.id, questionId: questionId(session), answer }, visitor, llm);
    const opened = await introduce(visitor);
    expect(opened).toMatchObject({ introduced: false, difficulty: 1 });
    await expect(takeTurn({ action: "end", sessionId: opened.id }, visitor, llm)).rejects.toMatchObject({
      status: 409,
    });

    const first = await reply(opened, "I build payment systems.");
    const reworded = await reply(first, "What do you mean by that?");
    expect(reworded).toMatchObject({ introduced: true, evaluations: [], topicIndex: 0, followUpCount: 0 });
    expect(questionId(reworded)).not.toBe(questionId(first));

    const probed = await reply(reworded, "Vague.");
    expect(probed.evaluations).toHaveLength(1);
    expect(probed.evaluations[0].messageId).toBe(probed.messages[5].id);
  });

  it("prepares the next topic during an answer, and never lets that get in the way", async () => {
    const visitor = randomUUID();
    const askQuestion = vi.fn(llm.askQuestion);
    const watched = { ...llm, askQuestion };
    const opened = await introduce(visitor);
    await prepareNextQuestion(opened.id, visitor, watched);
    expect(askQuestion).not.toHaveBeenCalled();

    const session = await skip(opened, visitor);
    await prepareNextQuestion(session.id, visitor, watched);
    await prepareNextQuestion(session.id, visitor, watched);
    await prepareNextQuestion(session.id, randomUUID(), watched);
    expect(askQuestion).toHaveBeenCalledOnce();

    const request = { action: "skip", sessionId: session.id, questionId: questionId(session) } as const;
    const moved = await takeTurn(request, visitor, watched);
    expect(askQuestion).toHaveBeenCalledOnce();
    expect(moved.topicIndex).toBe(1);
    expect(moved.messages.at(-1)!.content).toMatch(/^No problem at all\. Let's move on to Go\./);

    const broken = { ...llm, askQuestion: vi.fn().mockRejectedValue(new Error("down")) };
    await expect(prepareNextQuestion(session.id, visitor, broken)).resolves.toBeUndefined();
    await expect(skip(moved, visitor)).resolves.toMatchObject({ topicIndex: 2 });
  });

  it("records speech figures and only accepts one of two simultaneous answers", async () => {
    const visitor = randomUUID();
    const session = await start(visitor);
    const answer = () =>
      takeTurn(
        {
          action: "answer",
          sessionId: session.id,
          questionId: questionId(session),
          answer: "Um, I would use it.",
          speech: { durationMs: 3000, responseLatencyMs: 800 },
        },
        visitor,
        llm,
      );
    const results = await Promise.allSettled([answer(), answer()]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const saved = (await getSession(session.id, visitor))!;
    expect(saved.evaluations).toHaveLength(1);
    expect(saved.messages[3]).toMatchObject({
      wordCount: 5,
      fillerWordCount: 1,
      durationMs: 3000,
      responseLatencyMs: 800,
    });
  });

  it("saves nothing when the model fails, so the same answer can be retried", async () => {
    const visitor = randomUUID();
    const session = await start(visitor);
    const request = {
      action: "answer",
      sessionId: session.id,
      questionId: questionId(session),
      answer: "Vague.",
    } as const;
    const broken = { ...llm, askQuestion: vi.fn().mockRejectedValue(new Error("down")) };
    await expect(takeTurn(request, visitor, broken)).rejects.toThrow("down");
    await expect(getSession(session.id, visitor)).resolves.toEqual(session);
    await expect(takeTurn(request, visitor, llm)).resolves.toMatchObject({ followUpCount: 1 });
  });

  it("finishes with a report, then practises the same job with new questions", async () => {
    const visitor = randomUUID();
    const done = await finish(await start(visitor), visitor);
    expect(done.report).toMatchObject({ overallScore: 1, verdictBand: "No Hire", avgWpm: null });
    await expect(skip(done, visitor)).rejects.toMatchObject({ status: 409 });

    const retry = await practiseAgain(done.id, visitor, llm);
    expect(retry.roleProfile).toEqual(done.roleProfile);
    const before = new Set(done.messages.map((m) => m.content));
    const after = await finish(retry, visitor);
    expect(after.messages.filter((m) => m.role === "AI" && before.has(m.content))).toEqual([]);
  });

  it("hides interviews from other visitors", async () => {
    const [owner, stranger] = [randomUUID(), randomUUID()];
    const session = await start(owner);
    await expect(getSession(session.id, stranger)).resolves.toBeNull();
    await expect(skip(session, stranger)).rejects.toMatchObject({ status: 404 });
    await expect(practiseAgain(session.id, stranger, llm)).rejects.toMatchObject({ status: 404 });
    await expect(deleteSession(session.id, stranger)).rejects.toMatchObject({ status: 404 });
    await expect(listSessions(stranger, 10)).resolves.toEqual([]);
  });

  it("deletes everything belonging to an interview", async () => {
    const visitor = randomUUID();
    const session = await skip(await start(visitor), visitor);
    await deleteSession(session.id, visitor);
    const where = { sessionId: session.id };
    expect(await Promise.all([db().message.count({ where }), db().turnEvaluation.count({ where })])).toEqual([0, 0]);
  });
});
