import { expect, it } from "vitest";
import type { Difficulty, Evaluation } from "@/features/interview/schemas";
import { assessRoleFit, skillsToPractise } from "@/features/report/domain/roleFit";
import { PROFILE } from "./fixtures";

const evaluation = (skill: string, score: number, difficulty: Difficulty = 2): Evaluation => ({
  topic: skill,
  skill,
  nextAction: "next_topic",
  difficulty,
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
  const fit = assessRoleFit(
    profile,
    [evaluation("Kafka", 1), evaluation("kafka", 4), evaluation("Go", 4), evaluation("GraphQL", 2)],
    "mid",
  );
  expect(fit.requirements.map((r) => [r.skill, r.status, r.score, r.answers, r.depth])).toEqual([
    ["Kafka", "developing", 2.5, 2, 2],
    ["Go", "strong", 4, 1, 2],
    ["GraphQL", "gap", 2, 1, 0],
    ["Redis", "untested", null, 0, null],
  ]);
  expect(fit.mustHaves).toEqual({ total: 3, tested: 2, strong: 1 });
  expect(skillsToPractise(fit)).toEqual(["GraphQL", "Kafka", "Redis"]);
});

it("never lets a question beyond the level lower the score", () => {
  const poorStretch = [evaluation("Go", 4, 2), evaluation("Go", 2, 3)];
  const score = (evaluations: Evaluation[], level: "mid" | "senior") =>
    assessRoleFit(profile, evaluations, level).requirements[1];
  expect(score(poorStretch, "mid")).toMatchObject({ score: 4, depth: 2, answers: 2 });
  // A senior is expected to go that deep, so there it counts.
  expect(score(poorStretch, "senior")).toMatchObject({ score: 3, depth: 2 });
  expect(score([evaluation("Go", 4, 2), evaluation("Go", 5, 3)], "mid")).toMatchObject({ score: 4.5, depth: 3 });
});

it("shows no depth for an answer that is wrong or a gap overall", () => {
  const wrong = { ...evaluation("Go", 5), accuracyScore: 2 };
  const thin = { ...evaluation("Go", 3), clarityScore: 1, tradeoffsScore: 1 };
  expect([wrong, thin].map((e) => assessRoleFit(profile, [e], "mid").requirements[1].depth)).toEqual([0, 0]);
});
