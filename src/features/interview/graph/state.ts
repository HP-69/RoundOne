import { Annotation } from "@langchain/langgraph";
import type { GithubBrief } from "@/lib/githubBrief";
import type { Practice, QuestionInput, TranscriptLine } from "@/features/interview/llm/port";
import type { Difficulty, Evaluation, FinalReportData, PreparedQuestion, Topic } from "@/features/interview/schemas";
import type { Position, RoleProfile } from "@/features/position/schemas";
import type { AnswerTelemetry } from "@/features/interview/domain/telemetry";

export type CandidateAnswer = { content: string; telemetry: AnswerTelemetry; skipped?: boolean };

export type NextQuestion = {
  mode: Exclude<QuestionInput["mode"], "prepare_topic">;
  difficulty: Difficulty;
  acknowledgement?: string;
  /** Already worded by the evaluator. */
  question?: string;
};

const append = <T>() => Annotation<T[]>({ reducer: (current, update) => current.concat(update), default: () => [] });

/**
 * Postgres is the source of truth between requests: each invocation is hydrated from the
 * session row, runs until it needs the candidate again, and returns what changed.
 */
export const InterviewState = Annotation.Root({
  position: Annotation<Position>,
  /** What the job needs. Null until roleAnalyst has run. */
  profile: Annotation<RoleProfile | null>,
  topicCount: Annotation<number>,
  practice: Annotation<Practice | null>,
  /** Their public projects, so questions can be about work they have really done. */
  github: Annotation<GithubBrief | null>,

  topics: Annotation<Topic[]>,
  topicIndex: Annotation<number>,
  followUpCount: Annotation<number>,
  /** How hard the question now being answered is. */
  difficulty: Annotation<Difficulty>,
  /** How many times that question has been reworded. */
  clarifications: Annotation<number>,
  /** False until the candidate has introduced themselves. */
  introduced: Annotation<boolean>,
  /** What to ask next, decided by rubricEvaluator. Never persisted. */
  next: Annotation<NextQuestion | null>,
  /** Written in advance by prepareQuestion. Ignored unless it is for the topic being moved to. */
  prepared: Annotation<PreparedQuestion | null>,

  transcript: append<TranscriptLine>(),
  evaluations: append<Evaluation>(),
  telemetry: append<AnswerTelemetry>(),

  /** Answers not yet evaluated. The app supplies one per request; tests can supply a whole interview. */
  pendingAnswers: Annotation<CandidateAnswer[]>,
  /** Candidate asked to stop early: go straight to the report. */
  endRequested: Annotation<boolean>,

  report: Annotation<FinalReportData | null>,
});

export type InterviewStateType = typeof InterviewState.State;
