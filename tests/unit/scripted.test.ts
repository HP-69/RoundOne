import { describe, expect, it } from "vitest";
import { createScriptedLlm } from "@/features/interview/llm/scripted";
import { planProblem, verifyProfile } from "@/features/position/domain/roleProfile";
import { positionInputSchema } from "@/features/position/schemas";

const POSTING = `Payments Engineer
Requirements:
- 4+ years with Go and PostgreSQL
- Production experience running Kafka
Nice to have:
- Kubernetes
- Experience with Java or TypeScript`;

const position = positionInputSchema.parse({
  title: "Payments Engineer",
  level: "senior",
  round: "technical",
  jobDescription: POSTING,
  resume: "Built ledgers in Go.\nLed JavaScript training.",
});

it.each([
  ["Sorry, could you rephrase that?", true],
  ["What do you mean by delivery guarantees?", true],
  ["Honestly, I am not sure.", false],
  ["I'd make the consumer idempotent.", false],
])("%s -> clarification: %s", async (answer, clarification) => {
  const llm = createScriptedLlm();
  const profile = await llm.analyseRole(position);
  const [topic] = await llm.planTopics({ position, profile, practice: null, topicCount: 3 });
  const input = { position, profile, practice: null, topic, difficulty: 1 as const, question: "q", transcript: [] };
  const followUps = { missing: null, thin: null, good: null };
  await expect(llm.evaluate({ ...input, answer, followUps })).resolves.toMatchObject({ clarification });
});

describe("demo role reader", () => {
  it("reads skills, importance and evidence from the posting and resume", async () => {
    const raw = await createScriptedLlm().analyseRole(position);
    const profile = verifyProfile(raw, position);
    expect(profile.requirements.map((r) => [r.skill, r.importance])).toEqual([
      ["PostgreSQL", "must"],
      ["Go", "must"],
      ["Kafka", "must"],
      ["Kubernetes", "nice"],
      ["Java", "nice"],
      ["TypeScript", "nice"],
    ]);
    expect(profile.requirements[1]).toMatchObject({
      jobQuote: "4+ years with Go and PostgreSQL",
      resumeQuote: "Built ledgers in Go",
    });
    // "JavaScript" is not Java.
    expect(profile.requirements[4].resumeQuote).toBe("");
    expect(profile.family).toBe("backend");
  });

  it.each([3, 5, 7])("plans %i topics that satisfy the coverage rules", async (topicCount) => {
    const llm = createScriptedLlm();
    const profile = verifyProfile(await llm.analyseRole(position), position);
    const topics = await llm.planTopics({ position, profile, practice: null, topicCount });
    expect(topics).toHaveLength(topicCount);
    expect(planProblem(profile, topics)).toBeNull();
    const question = await llm.askQuestion({
      position,
      profile,
      practice: null,
      mode: "opening",
      topic: topics[0],
      difficulty: 1,
      lastEvaluation: null,
      transcript: [],
    });
    expect(question).toContain("Payments Engineer");
    expect(question).toContain("PostgreSQL");
  });

  it("practises the weakest skills first, without repeating questions", async () => {
    const llm = createScriptedLlm();
    const profile = verifyProfile(await llm.analyseRole(position), position);
    const first = await llm.planTopics({ position, profile, practice: null, topicCount: 3 });
    const ask = (practice: { skills: string[]; previousQuestions: string[] } | null, topic = first[2]) =>
      llm.askQuestion({
        position,
        profile,
        practice,
        mode: "opening",
        topic,
        difficulty: 2,
        lastEvaluation: null,
        transcript: [],
      });
    const practice = { skills: ["Kafka", "Go"], previousQuestions: [await ask(null)] };

    const retry = await llm.planTopics({ position, profile, practice, topicCount: 3 });
    expect(retry.map((t) => t.skill)).toEqual(["Kafka", "Go", "PostgreSQL"]);
    expect(await ask(practice)).not.toBe(await ask(null));
  });
});
