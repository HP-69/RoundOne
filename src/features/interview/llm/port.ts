import type { Domain, Evaluation, Level, ReportSynthesis, Rubric, Topic } from "@/features/interview/schemas";

export type TranscriptLine = { role: "AI" | "CANDIDATE"; content: string };

export type InterviewContext = { domain: Domain; level: Level; resumeContext: string | null };

export type QuestionInput = InterviewContext & {
  mode: "opening" | "follow_up" | "next_topic";
  topic: Topic;
  /** The evaluation that triggered this question; absent for the opening. */
  lastEvaluation: Evaluation | null;
  transcript: TranscriptLine[];
};

export type EvaluateInput = InterviewContext & { topic: Topic; question: string; answer: string };

export type ReportInput = InterviewContext & {
  overallScore: number;
  evaluations: Evaluation[];
  transcript: TranscriptLine[];
};

/** Everything the graph asks of a language model. Implemented by Gemini and by an offline script. */
export interface InterviewLlm {
  /** Stored on the session, so reports always say what produced them. */
  readonly name: string;
  planTopics(input: InterviewContext): Promise<Topic[]>;
  evaluate(input: EvaluateInput): Promise<Rubric>;
  askQuestion(input: QuestionInput): Promise<string>;
  synthesizeReport(input: ReportInput): Promise<ReportSynthesis>;
}
