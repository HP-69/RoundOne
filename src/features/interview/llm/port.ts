import type { Evaluation, ReportSynthesis, Rubric, Topic } from "@/features/interview/schemas";
import type { Position, RoleProfile } from "@/features/position/schemas";

export type TranscriptLine = { role: "AI" | "CANDIDATE"; content: string };

type JobContext = { position: Position; profile: RoleProfile };

export type PlanInput = JobContext & { topicCount: number };

export type QuestionInput = JobContext & {
  mode: "opening" | "follow_up" | "next_topic";
  topic: Topic;
  /** The evaluation that triggered this question; absent for the opening. */
  lastEvaluation: Evaluation | null;
  transcript: TranscriptLine[];
};

export type EvaluateInput = JobContext & { topic: Topic; question: string; answer: string };

export type ReportInput = JobContext & {
  overallScore: number;
  evaluations: Evaluation[];
  transcript: TranscriptLine[];
};

/** Everything the graph asks of a language model. Implemented by hosted models and by an offline script. */
export interface InterviewLlm {
  /** Stored on the session, so reports always say what produced them. */
  readonly name: string;
  analyseRole(position: Position): Promise<RoleProfile>;
  planTopics(input: PlanInput): Promise<Topic[]>;
  evaluate(input: EvaluateInput): Promise<Rubric>;
  askQuestion(input: QuestionInput): Promise<string>;
  synthesizeReport(input: ReportInput): Promise<ReportSynthesis>;
}
