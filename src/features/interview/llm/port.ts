import type { Difficulty, Evaluation, ReportSynthesis, Rubric, Topic } from "@/features/interview/schemas";
import type { Position, RoleProfile } from "@/features/position/schemas";

export type TranscriptLine = { role: "AI" | "CANDIDATE"; content: string };

/** Set when this interview retries an earlier one. */
export type Practice = {
  /** Skills to concentrate on, weakest first. */
  skills: string[];
  /** Asked last time, so they should not be asked again. */
  previousQuestions: string[];
};

type JobContext = { position: Position; profile: RoleProfile; practice: Practice | null };

export type PlanInput = JobContext & { topicCount: number };

export type QuestionInput = JobContext & {
  /** opening = the first scored question. clarify = reword the last question. */
  mode: "opening" | "clarify" | "follow_up" | "go_deeper" | "next_topic";
  difficulty: Difficulty;
  topic: Topic;
  /** The evaluation that triggered this question; absent for the opening. */
  lastEvaluation: Evaluation | null;
  transcript: TranscriptLine[];
};

export type EvaluateInput = JobContext & {
  topic: Topic;
  difficulty: Difficulty;
  question: string;
  answer: string;
  /** What was said before this question. */
  transcript: TranscriptLine[];
};

export type AnswerReview = {
  /** They asked about the question instead of answering it, so the rubric means nothing. */
  clarification: boolean;
  rubric: Rubric;
  /** The model that did the scoring, since failover can change it between turns. */
  model: string;
};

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
  evaluate(input: EvaluateInput): Promise<AnswerReview>;
  askQuestion(input: QuestionInput): Promise<string>;
  synthesizeReport(input: ReportInput): Promise<ReportSynthesis>;
}
