import type { InterviewLlm } from "@/features/interview/llm/port";
import type { CandidateAnswer } from "@/features/interview/graph/state";
import type { ReportSynthesis, Rubric } from "@/features/interview/schemas";
import { countFillerWords, countWords } from "@/features/interview/domain/telemetry";

export const TOPICS = ["A", "B", "C", "D", "E"].map((title) => ({ title, focus: `focus ${title}` }));

export const SYNTHESIS: ReportSynthesis = { verdictBand: "Hire", strengths: ["s"], weakAreas: ["w"], nextSteps: ["n"] };

export function rubric(depthScore: number, overrides: Partial<Rubric> = {}): Rubric {
  return { depthScore, accuracyScore: 3, clarityScore: 3, tradeoffsScore: 3, evidenceQuote: "", feedback: "ok", ...overrides };
}

/** LLM that replays depth scores in order and records every question it was asked for. */
export function fakeLlm(depths: number[], overrides: Partial<InterviewLlm> = {}) {
  const asked: { mode: string; topic: string }[] = [];
  let turn = 0;
  const llm: InterviewLlm = {
    name: "fake",
    planTopics: async () => TOPICS,
    evaluate: async () => rubric(depths[turn++]),
    askQuestion: async ({ mode, topic }) => {
      asked.push({ mode, topic: topic.title });
      return `${mode} ${topic.title}?`;
    },
    synthesizeReport: async () => SYNTHESIS,
    ...overrides,
  };
  return { llm, asked };
}

export function answer(content: string, durationMs: number | null = null, responseLatencyMs: number | null = null): CandidateAnswer {
  return {
    content,
    telemetry: { wordCount: countWords(content), fillerWordCount: countFillerWords(content), durationMs, responseLatencyMs },
  };
}
