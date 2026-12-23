import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createScriptedLlm } from "@/features/interview/llm/scripted";
import { startRequestSchema } from "@/features/interview/schemas";
import { continueWithout, finishInterview } from "@/features/interview/server/grading";
import { connectLiveCall, saveLiveTurn } from "@/features/interview/server/liveCalls";
import { getSession, startInterview, takeTurn } from "@/features/interview/server/service";
import { db } from "@/server/db/client";
import { placeCall } from "@/server/realtime/openai";
import { startFakeOpenAi } from "./fakeOpenAi";

const llm = createScriptedLlm();
const OFFER = "v=0 offer";
let openAi: Awaited<ReturnType<typeof startFakeOpenAi>>;

beforeAll(() => void vi.stubEnv("OPENAI_API_KEY", "sk-test"));
afterEach(() => openAi?.close());
afterAll(async () => {
  vi.unstubAllEnvs();
  await db().$disconnect();
});

async function start(visitor: string) {
  const input = startRequestSchema.parse({
    title: "Payments Engineer",
    level: "mid",
    round: "technical",
    topicCount: 3,
    jobDescription: "Must have: Kafka and Go.\nNice to have: GraphQL",
  });
  return startInterview(input, visitor, llm);
}
const connect = (sessionId: string, visitor: string) =>
  connectLiveCall({ sessionId, sdpOffer: OFFER }, visitor, (request) => placeCall(request, openAi.endpoint));

describe("a live call", () => {
  it("runs a whole interview from the server and saves every word", async () => {
    openAi = await startFakeOpenAi();
    const visitor = randomUUID();
    const session = await start(visitor);
    expect(session.transportMode).toBe("realtime");

    await expect(connect(session.id, visitor)).resolves.toEqual({ sdpAnswer: "v=0 answer", minutes: 23 });
    await vi.waitFor(async () => expect((await getSession(session.id, visitor))!.endedAt).not.toBeNull(), 8000);

    const [secret, call] = openAi.requests;
    expect(secret).toMatchObject({ path: "/v1/realtime/client_secrets", key: "sk-test" });
    expect(secret.body).not.toContain(visitor);
    expect(call).toMatchObject({ path: "/v1/realtime/calls", key: "ek_test", type: "application/sdp", body: OFFER });

    const done = (await getSession(session.id, visitor))!;
    // Mid level: topic one climbs three rungs, the other two start at the second.
    expect(done.messages).toHaveLength(1 + 2 * 8);
    expect(done.messages.map((m) => m.role)).toEqual(done.messages.map((_, i) => (i % 2 ? "CANDIDATE" : "AI")));
    expect(done.messages[1]).toMatchObject({ content: "Um, my reply 1.", fillerWordCount: 1, durationMs: 3000 });
    const row = await db().interviewSession.findUniqueOrThrow({
      where: { id: session.id },
      include: { messages: { where: { topicIndex: { not: null } }, orderBy: { sequence: "asc" } } },
    });
    expect(row).toMatchObject({ realtimeCallId: "rtc_1", status: "IN_PROGRESS", topicIndex: 2 });
    expect(row.startedAt).not.toBeNull();
    expect(row.messages.map((m) => [m.topicIndex, m.difficulty])).toEqual([
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 2],
      [2, 3],
    ]);
    expect(row.messages.every((m) => m.transcriptSource === "openai_realtime")).toBe(true);
    await expect(connect(session.id, visitor)).rejects.toMatchObject({ status: 409 });
  });

  it("places the call again with the API key when the sideband cannot find it", async () => {
    openAi = await startFakeOpenAi({ secretCallsCanBeJoined: false });
    const visitor = randomUUID();
    const session = await start(visitor);
    await connect(session.id, visitor);
    const calls = openAi.requests.filter((r) => r.path === "/v1/realtime/calls");
    expect(calls.map((c) => c.key)).toEqual(["ek_test", "sk-test"]);
    expect(calls[1].type).toContain("multipart/form-data");
    await vi.waitFor(async () => expect((await getSession(session.id, visitor))!.messages.length).toBeGreaterThan(1));
  });

  it("never tells the browser about a key", async () => {
    openAi = await startFakeOpenAi();
    const visitor = randomUUID();
    const answer = await connect((await start(visitor)).id, visitor);
    expect(JSON.stringify(answer)).not.toMatch(/sk-|ek_/);
  });

  it("is only for its owner, and cannot be answered as a typed interview", async () => {
    openAi = await startFakeOpenAi();
    const visitor = randomUUID();
    const session = await start(visitor);
    await expect(connect(session.id, randomUUID())).rejects.toMatchObject({ status: 404 });
    expect(openAi.requests).toEqual([]);
    const turn = { action: "skip", sessionId: session.id, questionId: session.messages[0].id } as const;
    await expect(takeTurn(turn, visitor, llm)).rejects.toMatchObject({ status: 409 });
  });

  it("explains a rejected key", async () => {
    openAi = await startFakeOpenAi();
    const request = { sdpOffer: OFFER, session: {}, safetyId: "x" };
    await expect(placeCall(request, { ...openAi.endpoint, apiKey: "wrong" })).rejects.toThrow(/OPENAI_API_KEY/);
  });

  it("ignores a call that has been replaced", async () => {
    const visitor = randomUUID();
    const session = await start(visitor);
    await db().interviewSession.update({ where: { id: session.id }, data: { realtimeCallId: "rtc_new" } });
    const state = { topicIndex: 0, difficulty: 1, clarifications: 0, introduced: true, asked: [] } as const;
    const turn = { answer: null, question: "Late?", state: { ...state, asked: [] }, ended: false };
    await expect(saveLiveTurn(session.id, "rtc_old", turn)).rejects.toThrow(/taken over/);
    expect((await getSession(session.id, visitor))!.messages).toHaveLength(1);
  });

  describe("once it is over", () => {
    /** A live interview with some turns already saved. */
    async function withAnswers(visitor: string, answers: string[]) {
      const session = await start(visitor);
      await db().interviewSession.update({ where: { id: session.id }, data: { realtimeCallId: "rtc" } });
      const asked: { difficulty: 1 | 2 | 3; solidity: number }[] = [];
      const base = { topicIndex: 0, clarifications: 0, introduced: true };
      const said = (content: string, tested: { solidity: 1 | 2 | 3; skipped: boolean } | null) => ({
        content,
        telemetry: { wordCount: 5, fillerWordCount: 0, durationMs: 3000, responseLatencyMs: 500 },
        tested: tested && { topicIndex: 0, difficulty: 1 as const, ...tested },
      });
      const save = (turn: Parameters<typeof saveLiveTurn>[2]) => saveLiveTurn(session.id, "rtc", turn);
      await save({
        answer: said("I am Ada.", null),
        question: "Q1?",
        state: { ...base, difficulty: 1, asked },
        ended: false,
      });
      for (const [i, content] of answers.entries()) {
        const skipped = content === "skip";
        asked.push({ difficulty: 1, solidity: 2 });
        await save({
          answer: said(content, { solidity: 2, skipped }),
          question: `Q${i + 2}?`,
          state: { ...base, difficulty: 1, asked: [...asked] },
          ended: false,
        });
      }
      return (await getSession(session.id, visitor))!;
    }

    it("scores every saved answer and writes the report", async () => {
      const visitor = randomUUID();
      const session = await withAnswers(visitor, ["Kafka is a log split into partitions.", "skip"]);
      expect(session).toMatchObject({ answered: 2, evaluations: [] });
      const done = await finishInterview(session.id, visitor, llm);
      expect(done).toMatchObject({ status: "COMPLETED", answered: 2, report: { avgResponseLatencyMs: 500 } });
      expect(done.evaluations.map((e) => [e.skill, e.evaluatedBy, e.nextAction])).toEqual([
        ["Kafka", "scripted", "follow_up"],
        ["Kafka", "rule: skipped", "follow_up"],
      ]);
      expect(done.messages.find((m) => m.id === done.evaluations[0].messageId)!.content).toContain(
        done.evaluations[0].evidenceQuote,
      );
      await expect(finishInterview(session.id, visitor, llm)).resolves.toEqual(done);
      await expect(finishInterview(session.id, randomUUID(), llm)).rejects.toMatchObject({ status: 404 });
    });

    it("writes nothing when grading fails, and leaves out requests to reword a question", async () => {
      const visitor = randomUUID();
      const session = await withAnswers(visitor, ["What do you mean?", "It is a log."]);
      const broken = { ...llm, synthesizeReport: vi.fn().mockRejectedValue(new Error("down")) };
      await expect(finishInterview(session.id, visitor, broken)).rejects.toThrow("down");
      await expect(getSession(session.id, visitor)).resolves.toEqual(session);
      expect((await finishInterview(session.id, visitor, llm)).evaluations).toHaveLength(1);
    });

    it("has nothing to report before a question has been answered", async () => {
      const visitor = randomUUID();
      const session = await withAnswers(visitor, []);
      await expect(finishInterview(session.id, visitor, llm)).rejects.toMatchObject({ status: 409 });
    });

    it("carries on by typing from the same question, keeping its place on the ladder", async () => {
      const visitor = randomUUID();
      const session = await withAnswers(visitor, ["Kafka is a log."]);
      const typed = await continueWithout(session.id, visitor, "text_demo", llm);
      expect(typed).toMatchObject({ transportMode: "text_demo", followUpCount: 1 });
      expect(typed.evaluations).toHaveLength(1);
      expect(typed.messages.at(-1)!.content).toBe("Q2?");
      const answer = { sessionId: typed.id, questionId: typed.messages.at(-1)!.id, answer: "No idea." };
      const next = await takeTurn({ action: "answer", ...answer }, visitor, llm);
      expect(next).toMatchObject({ topicIndex: 1, followUpCount: 0 });
    });

    it("asks the question that was due when the call dropped before it could be asked", async () => {
      const visitor = randomUUID();
      const session = await withAnswers(visitor, ["Kafka is a log."]);
      await db().message.delete({ where: { id: session.messages.at(-1)!.id } });
      const typed = await continueWithout(session.id, visitor, "text_demo", llm);
      expect(typed.messages.at(-1)).toMatchObject({ role: "AI" });
      expect(typed.messages.at(-1)!.content).toContain("stay on that");
    });
  });
});
