import { depthReached } from "@/features/interview/domain/depth";
import { countedEvaluations, overallScore } from "@/features/interview/domain/scoring";
import type { Difficulty, Evaluation } from "@/features/interview/schemas";
import { findRequirement } from "@/features/position/domain/roleProfile";
import type { Level } from "@/features/position/catalog";
import type { Requirement, RoleProfile } from "@/features/position/schemas";

export type FitStatus = "strong" | "developing" | "gap" | "untested";
export type RequirementFit = Requirement & {
  status: FitStatus;
  score: number | null;
  answers: number;
  /** The hardest question answered well. 0 when tested without success, null when untested. */
  depth: Difficulty | 0 | null;
};

export type RoleFit = {
  requirements: RequirementFit[];
  mustHaves: { total: number; tested: number; strong: number };
};

function statusFor(score: number): FitStatus {
  if (score >= 3.5) return "strong";
  return score >= 2.5 ? "developing" : "gap";
}

/** Scores each requirement of the job from the answers that tested it. */
export function assessRoleFit(profile: RoleProfile, evaluations: Evaluation[], level: Level): RoleFit {
  const requirements = profile.requirements.map((requirement): RequirementFit => {
    const relevant = evaluations.filter((e) => findRequirement(profile, e.skill) === requirement);
    if (relevant.length === 0) return { ...requirement, status: "untested", score: null, answers: 0, depth: null };
    const score = overallScore(countedEvaluations(relevant, level));
    return { ...requirement, status: statusFor(score), score, answers: relevant.length, depth: depthReached(relevant) };
  });
  const musts = requirements.filter((r) => r.importance === "must");
  return {
    requirements,
    mustHaves: {
      total: musts.length,
      tested: musts.filter((r) => r.status !== "untested").length,
      strong: musts.filter((r) => r.status === "strong").length,
    },
  };
}

/** Skills worth another round: weakest first, then must-haves that were never reached. */
export function skillsToPractise(fit: RoleFit): string[] {
  const weak = fit.requirements
    .filter((r) => r.status === "gap" || r.status === "developing")
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0));
  const missed = fit.requirements.filter((r) => r.status === "untested" && r.importance === "must");
  return [...weak, ...missed].map((r) => r.skill);
}
