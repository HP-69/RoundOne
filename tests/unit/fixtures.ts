import type { InterviewLlm } from "@/features/interview/llm/port";
import type { CandidateAnswer } from "@/features/interview/graph/state";
import { skillsFor } from "@/features/position/catalog";
import { positionInputSchema, type RoleProfile } from "@/features/position/schemas";
import type { ReportSynthesis, Rubric, Topic } from "@/features/interview/schemas";
import { countFillerWords, countWords } from "@/features/interview/domain/telemetry";

export const POSITION = positionInputSchema.parse({
  title: "Backend Engineer",
  company: "Acme",
  level: "mid",
  round: "technical",
});

/** Five topics, one per catalog skill of the position above. */
export const TOPICS: Topic[] = skillsFor("backend", "technical").map((skill, i) => ({
  title: "ABCDE"[i],
  skill,
  kind: "scenario",
  focus: `focus ${i}`,
  reason: "r",
}));

export const PROFILE: RoleProfile = {
  family: "backend",
  summary: "Builds payments",
  requirements: [
    { skill: "Kafka", importance: "must", jobQuote: "", resumeQuote: "" },
    { skill: "Go", importance: "must", jobQuote: "", resumeQuote: "" },
    { skill: "GraphQL", importance: "nice", jobQuote: "", resumeQuote: "" },
  ],
};

export const SYNTHESIS: ReportSynthesis = {
  summary: "sum",
  verdictBand: "Hire",
  strengths: ["s"],
  weakAreas: ["w"],
  nextSteps: ["n"],
};

export function rubric(depthScore: number, overrides: Partial<Rubric> = {}): Rubric {
  return {
    depthScore,
    accuracyScore: 3,
    clarityScore: 3,
    tradeoffsScore: 3,
    evidenceQuote: "",
    feedback: "ok",
    strongerAnswer: "better",
    ...overrides,
  };
}

/** LLM that replays depth scores in order and records every question it was asked for. */
export function fakeLlm(depths: number[], overrides: Partial<InterviewLlm> = {}) {
  const asked: { mode: string; topic: string; difficulty: number }[] = [];
  let turn = 0;
  const llm: InterviewLlm = {
    name: "fake",
    analyseRole: async () => PROFILE,
    planTopics: async () => TOPICS,
    evaluate: async () => ({ clarification: false, rubric: rubric(depths[turn++]), model: "fake" }),
    gradeAnswers: async ({ answers }) =>
      answers.map(() => ({ clarification: false, rubric: rubric(depths[turn++]), model: "fake" })),
    askQuestion: async ({ mode, topic, difficulty }) => {
      asked.push({ mode, topic: topic.title, difficulty });
      return `${mode} ${topic.title}?`;
    },
    synthesizeReport: async () => SYNTHESIS,
    ...overrides,
  };
  return { llm, asked };
}

export function answer(
  content: string,
  durationMs: number | null = null,
  responseLatencyMs: number | null = null,
): CandidateAnswer {
  return {
    content,
    telemetry: {
      wordCount: countWords(content),
      fillerWordCount: countFillerWords(content),
      durationMs,
      responseLatencyMs,
    },
  };
}
