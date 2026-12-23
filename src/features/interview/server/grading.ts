import type { Difficulty, Evaluation, FallbackMode, NextAction, SessionView } from "@/features/interview/schemas";
import { difficultySchema, evaluationSchema, rubricSchema } from "@/features/interview/schemas";
import { stepDue } from "@/features/interview/domain/liveInterview";
import { countWords } from "@/features/interview/domain/telemetry";
import { runInterviewGraph } from "@/features/interview/graph/interviewGraph";
import { skippedReview } from "@/features/interview/graph/nodes";
import type { InterviewLlm } from "@/features/interview/llm/port";
import { getInterviewer } from "@/features/interview/llm";
import { db } from "@/server/db/client";
import { ApiError } from "@/server/http/apiError";
import { locateQuote } from "@/shared/lib/evidence";
import { liveStateOf, stopLiveCall } from "./liveCalls";
import { chooseTransport, findOwned, getSession, hydrate, reportRow, takeTurn, type SessionRow } from "./service";

type Graded = { messageId: string; evaluation: Evaluation };

/** Ends an interview and writes its report. A live call is hung up first, then scored from what was saved. */
export async function finishInterview(
  id: string,
  visitor: string,
  llm: InterviewLlm = getInterviewer(),
): Promise<SessionView> {
  const row = await stopped(id, visitor);
  if (row.status === "COMPLETED") return (await getSession(id, visitor))!;
  if (row.transportMode !== "realtime") return takeTurn({ action: "end", sessionId: id }, visitor, llm);

  const input = await hydrate(row, visitor);
  const graded = await gradeAnswers(row, input, llm);
  const evaluations = inOrder(row, graded);
  if (evaluations.length === 0)
    throw new ApiError(409, "There's nothing to score yet. Answer at least one question after your introduction");
  const { report } = await runInterviewGraph(llm, { ...input, evaluations, endRequested: true });

  const now = new Date();
  await db().$transaction(async (tx) => {
    const claimed = await tx.interviewSession.updateMany({
      where: { id, version: row.version, status: "IN_PROGRESS" },
      data: { version: { increment: 1 }, status: "COMPLETED", completedAt: now, endedAt: row.endedAt ?? now },
    });
    if (claimed.count === 0) throw new ApiError(409, "This interview has moved on. Try again");
    await tx.turnEvaluation.createMany({ data: rowsFor(id, graded) });
    await tx.finalReport.create({ data: { sessionId: id, ...reportRow(report!) } });
  });
  return (await getSession(id, visitor))!;
}

/** Carries a live interview on without the live call, from the same question. */
export async function continueWithout(
  id: string,
  visitor: string,
  mode: FallbackMode,
  llm: InterviewLlm = getInterviewer(),
): Promise<SessionView> {
  const transportMode = chooseTransport(mode);
  const row = await stopped(id, visitor);
  if (row.status === "COMPLETED" || row.endedAt) throw new ApiError(409, "This interview is already finished");
  if (row.transportMode !== "realtime") return (await getSession(id, visitor))!;

  const input = await hydrate(row, visitor);
  const graded = await gradeAnswers(row, input, llm);
  const evaluations = inOrder(row, graded);
  const topic = input.topics[row.topicIndex];
  // Answers so far on this topic that got a score. The turn-based interview finds its place by counting these.
  const live = new Set(row.messages.filter((m) => m.topicIndex === row.topicIndex).map((m) => m.id));
  const followUpCount = [...row.evaluations, ...graded].filter((e) => live.has(e.messageId)).length;

  const last = row.messages[row.messages.length - 1];
  const step = stepDue(liveStateOf(row));
  const question =
    last.role === "AI" || step.mode === "closing"
      ? null
      : await llm.askQuestion({
          ...input,
          mode: step.mode === "probe" ? step.step.action : step.mode,
          difficulty: input.difficulty,
          topic,
          lastEvaluation: evaluations.at(-1) ?? null,
        });

  await db().$transaction(async (tx) => {
    const claimed = await tx.interviewSession.updateMany({
      where: { id, version: row.version, status: "IN_PROGRESS" },
      data: { version: { increment: 1 }, transportMode, realtimeCallId: null, followUpCount },
    });
    if (claimed.count === 0) throw new ApiError(409, "This interview has moved on. Try again");
    await tx.turnEvaluation.createMany({ data: rowsFor(id, graded) });
    if (question) {
      await tx.message.create({
        data: {
          sessionId: id,
          role: "AI",
          sequence: last.sequence + 1,
          content: question,
          wordCount: countWords(question),
        },
      });
    }
  });
  return (await getSession(id, visitor))!;
}

/** The interview as it stands once its live call, if there is one, is over. */
async function stopped(id: string, visitor: string): Promise<SessionRow> {
  // Ownership first, so that nobody can hang up on somebody else.
  if (!(await findOwned(id, visitor))) throw new ApiError(404, "Interview not found");
  await stopLiveCall(id);
  const row = await findOwned(id, visitor);
  if (!row) throw new ApiError(404, "Interview not found");
  return row;
}

const rowsFor = (sessionId: string, graded: Graded[]) =>
  graded.map(({ messageId, evaluation }) => ({ sessionId, messageId, ...evaluation }));

function inOrder(row: SessionRow, graded: Graded[]): Evaluation[] {
  const scored = new Map([
    ...row.evaluations.map((e) => [e.messageId, evaluationSchema.parse(e)] as const),
    ...graded.map((g) => [g.messageId, g.evaluation] as const),
  ]);
  return row.messages.flatMap((m) => scored.get(m.id) ?? []);
}

/** Scores the answers of a live call that have no score yet. Requests to reword a question are left out. */
async function gradeAnswers(
  row: SessionRow,
  input: Awaited<ReturnType<typeof hydrate>>,
  llm: InterviewLlm,
): Promise<Graded[]> {
  const done = new Set(row.evaluations.map((e) => e.messageId));
  const answers = row.messages.flatMap((message, i) => {
    if (message.topicIndex === null || done.has(message.id)) return [];
    const question = row.messages.slice(0, i).findLast((m) => m.role === "AI")?.content ?? "";
    return [
      {
        id: message.id,
        skipped: message.skipped,
        topicIndex: message.topicIndex,
        difficulty: difficultySchema.parse(message.difficulty),
        topic: input.topics[message.topicIndex],
        question,
        answer: message.content,
      },
    ];
  });

  const spoken = answers.filter((a) => !a.skipped);
  const grades = spoken.length ? await llm.gradeAnswers({ ...input, answers: spoken }) : [];
  if (grades.length !== spoken.length) throw new Error("Not every answer was graded");
  const gradeOf = new Map(spoken.map((a, i) => [a.id, grades[i]]));

  const scored = answers.filter((a) => !gradeOf.get(a.id)?.clarification);
  const now = { topicIndex: row.topicIndex, difficulty: input.difficulty };
  return scored.map((a, i) => {
    const { rubric, model } = gradeOf.get(a.id) ?? skippedReview(a.topic);
    const parsed = rubricSchema.parse(rubric);
    return {
      messageId: a.id,
      evaluation: evaluationSchema.parse({
        ...parsed,
        // A quote the candidate never said is dropped, not shown.
        evidenceQuote: locateQuote(a.answer, parsed.evidenceQuote)?.text ?? "",
        topic: a.topic.title,
        skill: a.topic.skill,
        evaluatedBy: model,
        difficulty: a.difficulty,
        nextAction: actionBetween(a, scored[i + 1] ?? (row.endedAt ? null : now)),
      }),
    };
  });
}

type Place = { topicIndex: number; difficulty: Difficulty };

/** What the interviewer did after an answer, read back from where it went next. */
function actionBetween(from: Place, to: Place | null): NextAction {
  if (!to) return "finish";
  if (to.topicIndex !== from.topicIndex) return "next_topic";
  return to.difficulty > from.difficulty ? "go_deeper" : "follow_up";
}
