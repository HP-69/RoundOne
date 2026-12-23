import type { Difficulty, Evaluation, ReportSynthesis, Rubric, Topic } from "@/features/interview/schemas";
import type { GithubBrief } from "@/lib/githubBrief";
import type { Step } from "@/features/interview/domain/depth";
import type { Position, RoleProfile } from "@/features/position/schemas";

export type TranscriptLine = { role: "AI" | "CANDIDATE"; content: string };

/** Set when this interview retries an earlier one. */
export type Practice = {
  /** Skills to concentrate on, weakest first. */
  skills: string[];
  /** Asked last time, so they should not be asked again. */
  previousQuestions: string[];
};

export type JobContext = {
  position: Position;
  profile: RoleProfile;
  practice: Practice | null;
  /** Their public projects, if they shared a profile. */
  github?: GithubBrief | null;
};

export type PlanInput = JobContext & { topicCount: number };

export type QuestionInput = JobContext & {
  /**
   * opening = the first scored question. clarify = reword the last question.
   * prepare_topic = next_topic, but written before the current topic has ended.
   */
  mode: "opening" | "prepare_topic" | "clarify" | "follow_up" | "go_deeper" | "next_topic";
  difficulty: Difficulty;
  topic: Topic;
  /** The evaluation that triggered this question; absent for the opening. */
  lastEvaluation: Evaluation | null;
  transcript: TranscriptLine[];
};

/** What the interviewer will do after the answer, by how solid it turns out to be: 1, 2, or 3 and up. Null means leave the topic. */
export type FollowUpPlan = { missing: Step | null; thin: Step | null; good: Step | null };

export type EvaluateInput = JobContext & {
  topic: Topic;
  difficulty: Difficulty;
  question: string;
  answer: string;
  followUps: FollowUpPlan;
  /** What was said before this question. */
  transcript: TranscriptLine[];
};

export type AnswerReview = {
  /** They asked about the question instead of answering it, so the rubric means nothing. */
  clarification: boolean;
  rubric: Rubric;
  /** The model that did the scoring, since failover can change it between turns. */
  model: string;
  /** Said before the next question. */
  acknowledgement?: string;
  /** The follow-up or rewording, written in the same call so that the candidate waits for one call, not two. */
  followUp?: string;
};

export type GradeInput = JobContext & {
  /** Answers from a call that has ended, in the order they were given. */
  answers: { topic: Topic; difficulty: Difficulty; question: string; answer: string }[];
  transcript: TranscriptLine[];
};

export type Grade = Pick<AnswerReview, "clarification" | "rubric" | "model">;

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
  /** Scores a finished conversation: one grade per answer, in the same order. */
  gradeAnswers(input: GradeInput): Promise<Grade[]>;
  askQuestion(input: QuestionInput): Promise<string>;
  synthesizeReport(input: ReportInput): Promise<ReportSynthesis>;
}
