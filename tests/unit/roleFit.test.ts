import { expect, it } from "vitest";
import type { Evaluation } from "@/features/interview/schemas";
import { assessRoleFit, skillsToPractise } from "@/features/report/domain/roleFit";
import { PROFILE } from "./fixtures";

const evaluation = (skill: string, score: number): Evaluation => ({
  topic: skill,
  skill,
  nextAction: "next_topic",
  difficulty: 2,
  evaluatedBy: "fake",
  evidenceQuote: "",
  feedback: "f",
  strongerAnswer: "s",
  depthScore: score,
  accuracyScore: score,
  clarityScore: score,
  tradeoffsScore: score,
});
const profile = {
  ...PROFILE,
  requirements: [
    ...PROFILE.requirements,
    { skill: "Redis", importance: "must" as const, jobQuote: "", resumeQuote: "" },
  ],
};

it("scores each requirement from the answers that tested it", () => {
  const fit = assessRoleFit(profile, [
    evaluation("Kafka", 1),
    evaluation("kafka", 4),
    evaluation("Go", 4),
    evaluation("GraphQL", 2),
  ]);
  expect(fit.requirements.map((r) => [r.skill, r.status, r.score, r.answers])).toEqual([
    ["Kafka", "developing", 2.5, 2],
    ["Go", "strong", 4, 1],
    ["GraphQL", "gap", 2, 1],
    ["Redis", "untested", null, 0],
  ]);
  expect(fit.mustHaves).toEqual({ total: 3, tested: 2, strong: 1 });
  expect(skillsToPractise(fit)).toEqual(["GraphQL", "Kafka", "Redis"]);
});
