import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createScriptedLlm } from "@/features/interview/llm/scripted";
import { startRequestSchema } from "@/features/interview/schemas";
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
});
