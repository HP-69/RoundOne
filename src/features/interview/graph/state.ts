import { Annotation } from "@langchain/langgraph";
import type { Practice, TranscriptLine } from "@/features/interview/llm/port";
import type { Evaluation, FinalReportData, Topic } from "@/features/interview/schemas";
import type { Position, RoleProfile } from "@/features/position/schemas";
import type { AnswerTelemetry } from "@/features/interview/domain/telemetry";

export type CandidateAnswer = { content: string; telemetry: AnswerTelemetry; skipped?: boolean };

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

  topics: Annotation<Topic[]>,
  topicIndex: Annotation<number>,
  followUpCount: Annotation<number>,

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
