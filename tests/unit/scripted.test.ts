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
  title: "Payments Engineer", level: "senior", round: "technical", jobDescription: POSTING, resume: "Built ledgers in Go.\nLed JavaScript training.",
});

describe("demo role reader", () => {
  it("reads skills, importance and evidence from the posting and resume", async () => {
    const raw = await createScriptedLlm().analyseRole(position);
    const profile = verifyProfile(raw, position);
    expect(profile.requirements.map((r) => [r.skill, r.importance])).toEqual([
      ["PostgreSQL", "must"], ["Go", "must"], ["Kafka", "must"], ["Kubernetes", "nice"], ["Java", "nice"], ["TypeScript", "nice"],
    ]);
    expect(profile.requirements[1]).toMatchObject({ jobQuote: "4+ years with Go and PostgreSQL", resumeQuote: "Built ledgers in Go" });
    // "JavaScript" is not Java.
    expect(profile.requirements[4].resumeQuote).toBe("");
    expect(profile.family).toBe("backend");
  });

  it.each([3, 5, 7])("plans %i topics that satisfy the coverage rules", async (topicCount) => {
    const llm = createScriptedLlm();
    const profile = verifyProfile(await llm.analyseRole(position), position);
    const topics = await llm.planTopics({ position, profile, topicCount });
    expect(topics).toHaveLength(topicCount);
    expect(planProblem(profile, topics)).toBeNull();
    const question = await llm.askQuestion({ position, profile, mode: "opening", topic: topics[0], lastEvaluation: null, transcript: [] });
    expect(question).toContain("Payments Engineer");
    expect(question).toContain("PostgreSQL");
  });
});
