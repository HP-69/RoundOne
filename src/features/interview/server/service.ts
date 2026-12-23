import { z } from "zod";
import {
  levelSchema,
  roleProfileSchema,
  roundSchema,
  type Position,
  type RoleProfile,
} from "@/features/position/schemas";
import type { Prisma } from "@/generated/prisma/client";
import { prepareQuestion } from "@/features/interview/graph/prepare";
import { runInterviewGraph } from "@/features/interview/graph/interviewGraph";
import type { CandidateAnswer, InterviewStateType } from "@/features/interview/graph/state";
import { githubBriefFor, requireGithubUsername } from "@/lib/githubContext";
import type { GithubBrief } from "@/lib/githubBrief";
import { realtimeEnabled, voiceEnabled } from "@/server/config/env";
import { log } from "@/server/observability/logger";
import { db } from "@/server/db/client";
import { ApiError } from "@/server/http/apiError";
import { assessRoleFit, skillsToPractise } from "@/features/report/domain/roleFit";
import type { InterviewLlm, Practice } from "@/features/interview/llm/port";
import { getInterviewer } from "@/features/interview/llm";
import {
  candidateContextSchema,
  difficultySchema,
  evaluationSchema,
  preparedQuestionSchema,
  topicSchema,
  transportModeSchema,
  type CandidateContext,
  type FinalReportData,
  type SessionView,
  type StartInput,
  type TransportMode,
  type TurnRequest,
  type TranscriptSource,
  type VerdictBand,
} from "@/features/interview/schemas";
import { countFillerWords, countWords } from "@/features/interview/domain/telemetry";

const sessionInclude = {
  messages: { orderBy: { sequence: "asc" } },
  evaluations: { orderBy: { message: { sequence: "asc" } } },
  report: true,
} satisfies Prisma.InterviewSessionInclude;

export type SessionRow = Prisma.InterviewSessionGetPayload<{ include: typeof sessionInclude }>;

const BAND_TO_DB = {
  "Strong Hire": "STRONG_HIRE",
  Hire: "HIRE",
  "Lean No Hire": "LEAN_NO_HIRE",
  "No Hire": "NO_HIRE",
} as const satisfies Record<VerdictBand, string>;

const BAND_FROM_DB = {
  STRONG_HIRE: "Strong Hire",
  HIRE: "Hire",
  LEAN_NO_HIRE: "Lean No Hire",
  NO_HIRE: "No Hire",
} as const;

const stringList = z.array(z.string());

export function toPosition(row: SessionRow): Position {
  return {
    title: row.positionTitle,
    company: row.company,
    level: levelSchema.parse(row.level),
    round: roundSchema.parse(row.round),
    jobDescription: row.jobDescription,
    resume: row.resumeContext,
  };
}

export const contextOf = (row: SessionRow): CandidateContext | null =>
  candidateContextSchema.nullable().parse(row.candidateContext);

export function toView(row: SessionRow): SessionView {
  // The posting and resume stay on the server; the browser never needs them back.
  const { title, company, level, round } = toPosition(row);
  const scored = new Set(row.evaluations.map((e) => e.messageId));
  return {
    id: row.id,
    position: { title, company, level, round },
    roleProfile: roleProfileSchema.parse(row.roleProfile),
    evaluator: row.evaluator,
    isSample: row.visitorId === null,
    status: row.status,
    topics: z.array(topicSchema).parse(row.topics),
    topicIndex: row.topicIndex,
    followUpCount: row.followUpCount,
    difficulty: difficultySchema.parse(row.difficulty),
    introduced: row.introduced,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
    transportMode: transportModeSchema.parse(row.transportMode),
    endedAt: row.endedAt?.toISOString() ?? null,
    answered: row.evaluations.length + row.messages.filter((m) => m.topicIndex !== null && !scored.has(m.id)).length,
    repos: contextOf(row)?.github?.repos.map(({ name, url }) => ({ name, url })) ?? [],
    messages: row.messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      durationMs: m.audioDurationMs,
      wordCount: m.wordCount,
      fillerWordCount: m.fillerWordCount,
      responseLatencyMs: m.responseLatencyMs,
      skipped: m.skipped,
    })),
    evaluations: row.evaluations.map((e) => ({
      id: e.id,
      messageId: e.messageId,
      topic: e.topic,
      skill: e.skill,
      depthScore: e.depthScore,
      accuracyScore: e.accuracyScore,
      clarityScore: e.clarityScore,
      tradeoffsScore: e.tradeoffsScore,
      evidenceQuote: e.evidenceQuote,
      feedback: e.feedback,
      strongerAnswer: e.strongerAnswer,
      evaluatedBy: e.evaluatedBy,
      difficulty: difficultySchema.parse(e.difficulty),
      nextAction: e.nextAction,
    })),
    report: row.report && {
      overallScore: row.report.overallScore,
      verdictBand: BAND_FROM_DB[row.report.verdictBand],
      summary: row.report.summary,
      strengths: stringList.parse(row.report.strengths),
      weakAreas: stringList.parse(row.report.weakAreas),
      nextSteps: stringList.parse(row.report.nextSteps),
      avgWpm: row.report.avgWpm,
      totalFillerWords: row.report.totalFillerWords,
      avgResponseLatencyMs: row.report.avgResponseLatencyMs,
    },
  };
}

/** Someone else's interview is reported as missing, so ids cannot be probed. */
export async function findOwned(id: string, visitor: string): Promise<SessionRow | null> {
  return db().interviewSession.findFirst({ where: { id, visitorId: visitor }, include: sessionInclude });
}

/** Readable by its owner, or by anyone if it is a sample. */
export async function getSession(id: string, visitor: string): Promise<SessionView | null> {
  const row = await db().interviewSession.findFirst({
    where: { id, OR: [{ visitorId: visitor }, { visitorId: null }] },
    include: sessionInclude,
  });
  return row && toView(row);
}

export async function deleteSession(id: string, visitor: string): Promise<void> {
  const { count } = await db().interviewSession.deleteMany({ where: { id, visitorId: visitor } });
  if (count === 0) throw new ApiError(404, "Interview not found");
}

export type SessionSummary = {
  id: string;
  position: SessionView["position"];
  createdAt: string;
  status: SessionView["status"];
  overallScore: number | null;
  verdictBand: VerdictBand | null;
};

export async function listSessions(visitor: string, limit: number): Promise<SessionSummary[]> {
  const rows = await db().interviewSession.findMany({
    where: { visitorId: visitor },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { report: { select: { overallScore: true, verdictBand: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    position: {
      title: row.positionTitle,
      company: row.company,
      level: levelSchema.parse(row.level),
      round: roundSchema.parse(row.round),
    },
    createdAt: row.createdAt.toISOString(),
    status: row.status,
    overallScore: row.report?.overallScore ?? null,
    verdictBand: row.report ? BAND_FROM_DB[row.report.verdictBand] : null,
  }));
}

export async function findSampleId(): Promise<string | null> {
  const sample = await db().interviewSession.findFirst({
    where: { visitorId: null, status: "COMPLETED" },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return sample?.id ?? null;
}

export async function startInterview(
  input: StartInput,
  visitor: string,
  llm: InterviewLlm = getInterviewer(),
): Promise<SessionView> {
  const { topicCount, github: profile, transportMode, ...position } = input;
  const transport = chooseTransport(transportMode);
  const github = profile ? await githubBriefFor(requireGithubUsername(profile)) : null;
  const state = await runInterviewGraph(llm, { position, topicCount, github });
  return createSession(state, visitor, llm, transport);
}

/** The ways of talking this deployment has keys for. Typing always works. */
export const availableTransports = (): Record<TransportMode, boolean> => ({
  realtime: realtimeEnabled(),
  deepgram_stt: voiceEnabled(),
  text_demo: true,
});

/** An explicit choice is never swapped for another one behind the candidate's back. */
export function chooseTransport(wanted?: TransportMode): TransportMode {
  const available = availableTransports();
  if (!wanted) return available.realtime ? "realtime" : available.deepgram_stt ? "deepgram_stt" : "text_demo";
  if (!available[wanted]) {
    const key = wanted === "realtime" ? "OPENAI_API_KEY" : "DEEPGRAM_API_KEY";
    throw new ApiError(400, `That way of talking needs ${key} in .env. Choose another one.`);
  }
  return wanted;
}

/** A new interview for the same job, aimed at the skills that went worst last time. */
export async function practiseAgain(
  id: string,
  visitor: string,
  llm: InterviewLlm = getInterviewer(),
): Promise<SessionView> {
  const row = await findOwned(id, visitor);
  if (!row) throw new ApiError(404, "Interview not found");
  if (row.status !== "COMPLETED") throw new ApiError(409, "Finish this interview first");
  const state = await runInterviewGraph(llm, {
    position: toPosition(row),
    profile: toView(row).roleProfile,
    topicCount: row.maxTopics,
    practice: practiceFrom(row),
    github: contextOf(row)?.github ?? null,
    // They introduced themselves last time.
    introduced: true,
  });
  const transport = transportModeSchema.parse(row.transportMode);
  return createSession(
    state,
    visitor,
    llm,
    // A key may have been removed since the last interview.
    availableTransports()[transport] ? transport : chooseTransport(),
    row.id,
  );
}

function practiceFrom(row: SessionRow): Practice {
  const { roleProfile, evaluations, messages, position } = toView(row);
  const weak = skillsToPractise(assessRoleFit(roleProfile, evaluations, position.level));
  return {
    // Nothing weak: go round the whole job again.
    skills: weak.length ? weak : roleProfile.requirements.map((r) => r.skill),
    previousQuestions: messages.filter((m) => m.role === "AI").map((m) => m.content),
  };
}

async function createSession(
  state: InterviewStateType,
  visitor: string,
  llm: InterviewLlm,
  transportMode: TransportMode,
  practiceOfId?: string,
) {
  const { position, topicCount } = state;
  const profile = state.profile!;
  const { id } = await db().interviewSession.create({
    data: {
      visitorId: visitor,
      practiceOfId,
      positionTitle: position.title,
      company: position.company,
      domain: profile.family,
      level: position.level,
      round: position.round,
      jobDescription: position.jobDescription,
      resumeContext: position.resume,
      roleProfile: profile,
      evaluator: llm.name,
      transportMode,
      githubUsername: state.github?.username,
      candidateContext: contextFrom(profile, state.github),
      topics: state.topics,
      currentTopic: state.topics[0].title,
      maxTopics: topicCount,
      introduced: state.introduced,
      difficulty: state.difficulty,
      messages: { create: { role: "AI", sequence: 0, ...aiMessage(state) } },
    },
    select: { id: true },
  });
  // Read separately: inside the write's transaction, Prisma would overlap queries on one connection.
  return (await getSession(id, visitor))!;
}

const contextFrom = (profile: RoleProfile, github: GithubBrief | null): CandidateContext => ({
  github,
  job: profile.summary,
  resume: profile.requirements.map((r) => r.resumeQuote).filter(Boolean),
});

function aiMessage(state: InterviewStateType) {
  const content = state.transcript.at(-1)!.content;
  return { content, wordCount: countWords(content) };
}

export async function takeTurn(
  request: TurnRequest,
  visitor: string,
  llm: InterviewLlm = getInterviewer(),
): Promise<SessionView> {
  const row = await findOwned(request.sessionId, visitor);
  if (!row) throw new ApiError(404, "Interview not found");
  if (row.status === "COMPLETED") throw new ApiError(409, "This interview is already finished");
  if (row.transportMode === "realtime") throw new ApiError(409, "This interview is a live call. Answer by voice");

  const lastMessage = row.messages[row.messages.length - 1];
  const pendingAnswers: CandidateAnswer[] = [];
  if (request.action === "answer") {
    if (request.questionId !== lastMessage.id) throw new ApiError(409, "This question was already answered");
    pendingAnswers.push({
      content: request.answer,
      telemetry: {
        wordCount: countWords(request.answer),
        fillerWordCount: countFillerWords(request.answer),
        durationMs: request.speech?.durationMs ?? null,
        responseLatencyMs: request.speech?.responseLatencyMs ?? null,
      },
    });
  } else if (request.action === "skip") {
    if (request.questionId !== lastMessage.id) throw new ApiError(409, "This question was already answered");
    pendingAnswers.push({
      content: "(Skipped)",
      skipped: true,
      telemetry: { wordCount: 0, fillerWordCount: 0, durationMs: null, responseLatencyMs: null },
    });
  } else if (row.evaluations.length === 0) {
    throw new ApiError(409, "Answer at least one question after your introduction before asking for a report");
  }

  const state = await runInterviewGraph(llm, {
    ...(await hydrate(row, visitor)),
    pendingAnswers,
    endRequested: request.action === "end",
  });

  const source = request.action === "answer" ? (request.speech ? "deepgram" : "manual") : null;
  await persistTurn(row, state, pendingAnswers[0], lastMessage.sequence, source);
  return (await getSession(row.id, visitor))!;
}

/** Everything the graph needs to carry on from where the session row left off. */
export async function hydrate(row: SessionRow, visitor: string) {
  const view = toView(row);
  return {
    position: toPosition(row),
    profile: view.roleProfile,
    topicCount: row.maxTopics,
    practice: await practiceOf(row, visitor),
    github: contextOf(row)?.github ?? null,
    topics: view.topics,
    topicIndex: row.topicIndex,
    followUpCount: row.followUpCount,
    difficulty: view.difficulty,
    clarifications: row.clarifications,
    introduced: row.introduced,
    prepared: preparedQuestionSchema.nullable().parse(row.preparedQuestion),
    transcript: transcriptOf(view),
    evaluations: view.evaluations.map((e) => evaluationSchema.parse(e)),
    telemetry: view.messages.filter((m) => m.role === "CANDIDATE"),
  };
}

export const transcriptOf = (view: SessionView) => view.messages.map(({ role, content }) => ({ role, content }));

export async function practiceOf(row: SessionRow, visitor: string): Promise<Practice | null> {
  const original = row.practiceOfId ? await findOwned(row.practiceOfId, visitor) : null;
  return original && practiceFrom(original);
}

/**
 * Writes the next topic's question while the candidate is answering, so that moving on needs no extra wait.
 * Only an optimisation: if it fails or comes too late, takeTurn asks the model as usual.
 */
export async function prepareNextQuestion(
  id: string,
  visitor: string,
  llm: InterviewLlm = getInterviewer(),
): Promise<void> {
  try {
    const row = await findOwned(id, visitor);
    // Before the introduction there is nothing to build on yet.
    if (!row || row.status === "COMPLETED" || !row.introduced) return;
    // A live call words its own questions.
    if (row.transportMode === "realtime") return;
    const ready = preparedQuestionSchema.nullable().parse(row.preparedQuestion);
    if (ready?.topicIndex === row.topicIndex + 1) return;

    const view = toView(row);
    const prepared = await prepareQuestion(llm, {
      position: toPosition(row),
      profile: view.roleProfile,
      practice: await practiceOf(row, visitor),
      github: contextOf(row)?.github ?? null,
      topics: view.topics,
      topicIndex: row.topicIndex,
      lastEvaluation: null,
      transcript: transcriptOf(view),
    });
    if (!prepared) return;
    // Matches nothing if the interview has already moved on without it.
    await db().interviewSession.updateMany({
      where: { id, topicIndex: row.topicIndex, status: "IN_PROGRESS" },
      data: { preparedQuestion: prepared },
    });
  } catch (error) {
    log.warn("interview.prepare_failed", { error });
  }
}

/** Nothing is written until the whole graph step has succeeded, so a failed turn can simply be retried. */
async function persistTurn(
  row: SessionRow,
  state: InterviewStateType,
  answer: CandidateAnswer | undefined,
  lastSequence: number,
  transcriptSource: TranscriptSource | null,
) {
  const now = new Date();
  await db().$transaction(async (tx) => {
    const claimed = await tx.interviewSession.updateMany({
      where: { id: row.id, version: row.version, status: "IN_PROGRESS" },
      data: {
        version: { increment: 1 },
        topicIndex: state.topicIndex,
        followUpCount: state.followUpCount,
        difficulty: state.difficulty,
        clarifications: state.clarifications,
        introduced: state.introduced,
        currentTopic: state.topics[state.topicIndex].title,
        startedAt: row.startedAt ?? now,
        ...(state.report && { status: "COMPLETED", completedAt: now, endedAt: row.endedAt ?? now }),
      },
    });
    if (claimed.count === 0) throw new ApiError(409, "This question was already answered");

    if (answer) {
      // Introductions and requests to reword a question are kept but not scored.
      const evaluation = state.evaluations[row.evaluations.length];
      const { durationMs: audioDurationMs, ...telemetry } = answer.telemetry;
      await tx.message.create({
        data: {
          sessionId: row.id,
          role: "CANDIDATE",
          sequence: lastSequence + 1,
          content: answer.content,
          skipped: answer.skipped ?? false,
          ...telemetry,
          audioDurationMs,
          transcriptSource,
          ...(evaluation && { evaluation: { create: { sessionId: row.id, ...evaluation } } }),
        },
      });
    }
    if (state.report) {
      await tx.finalReport.create({ data: { sessionId: row.id, ...reportRow(state.report) } });
    } else {
      await tx.message.create({
        data: { sessionId: row.id, role: "AI", sequence: lastSequence + 2, ...aiMessage(state) },
      });
    }
  });
}

export const reportRow = (report: FinalReportData) => ({ ...report, verdictBand: BAND_TO_DB[report.verdictBand] });
