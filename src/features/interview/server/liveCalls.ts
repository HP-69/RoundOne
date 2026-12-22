import { createHash } from "node:crypto";
import { liveMinutes, type LiveState } from "@/features/interview/domain/liveInterview";
import { sessionSettings, type LiveContext } from "@/features/interview/realtime/instructions";
import { Conductor, type LiveTurn } from "@/features/interview/realtime/conductor";
import { difficultySchema, type LiveCallAnswer } from "@/features/interview/schemas";
import { countWords } from "@/features/interview/domain/telemetry";
import { env } from "@/server/config/env";
import { db } from "@/server/db/client";
import { ApiError } from "@/server/http/apiError";
import { log } from "@/server/observability/logger";
import { placeCall } from "@/server/realtime/openai";
import { contextOf, findOwned, practiceOf, toPosition, toView, transcriptOf, type SessionRow } from "./service";

/**
 * Calls being run by this process, by interview. A call lives in the process that placed it, so this needs a server
 * that keeps running, not one started per request. Kept on globalThis because routes are bundled separately.
 */
const globalForCalls = globalThis as unknown as { liveCalls?: Map<string, Conductor> };
const calls = (globalForCalls.liveCalls ??= new Map());

/** Connects the browser's call to the voice model, with this server in charge of it. */
export async function connectLiveCall(
  { sessionId, sdpOffer }: { sessionId: string; sdpOffer: string },
  visitor: string,
  place = placeCall,
): Promise<LiveCallAnswer> {
  const found = await findOwned(sessionId, visitor);
  if (!found) throw new ApiError(404, "Interview not found");
  if (found.transportMode !== "realtime") throw new ApiError(409, "This interview isn't a live call");
  // Whatever an earlier connection still holds is saved before the interview is read again.
  await calls.get(sessionId)?.replace();
  const row = (await findOwned(sessionId, visitor)) ?? found;
  if (row.status === "COMPLETED" || row.endedAt) throw new ApiError(409, "This interview is already finished");

  const context = await liveContext(row, visitor);
  const call = await place({
    sdpOffer,
    session: sessionSettings(env().OPENAI_REALTIME_MODEL, context),
    safetyId: createHash("sha256").update(visitor).digest("hex"),
  });
  const hangUp = async () => {
    await call.hangUp();
    call.sideband.close();
  };

  try {
    // From here on only this call may write to the interview.
    const { count } = await db().interviewSession.updateMany({
      where: { id: row.id, status: "IN_PROGRESS", endedAt: null },
      data: { realtimeCallId: call.callId, startedAt: row.startedAt ?? new Date() },
    });
    if (count === 0) throw new ApiError(409, "This interview is already finished");
  } catch (error) {
    await hangUp();
    throw error;
  }

  const minutes = liveMinutes(row.maxTopics);
  const conductor: Conductor = new Conductor({
    send: call.sideband.send,
    save: (turn) => saveLiveTurn(row.id, call.callId, turn),
    onEnd: (reason) => {
      log.info("realtime.ended", { callId: call.callId, reason });
      if (calls.get(row.id) === conductor) calls.delete(row.id);
      void hangUp();
    },
    context,
    state: liveStateOf(row),
    transcript: transcriptOf(toView(row)),
    limitMs: minutes * 60_000,
  });
  calls.set(row.id, conductor);
  call.sideband.listen(
    (event) => conductor.handle(event),
    () => void conductor.dropped(),
  );
  log.info("realtime.connected", { callId: call.callId });
  return { sdpAnswer: call.sdpAnswer, minutes };
}

/** Ends the call if this process is running it, once everything said so far is saved. */
export async function stopLiveCall(sessionId: string): Promise<void> {
  await calls.get(sessionId)?.stop();
}

async function liveContext(row: SessionRow, visitor: string): Promise<LiveContext> {
  const view = toView(row);
  return {
    position: toPosition(row),
    profile: view.roleProfile,
    practice: await practiceOf(row, visitor),
    github: contextOf(row)?.github ?? null,
    topics: view.topics,
  };
}

export function liveStateOf(row: SessionRow): LiveState {
  return {
    topicIndex: row.topicIndex,
    difficulty: difficultySchema.parse(row.difficulty),
    clarifications: row.clarifications,
    introduced: row.introduced,
    asked: row.messages
      .filter((m) => m.topicIndex === row.topicIndex && m.solidity !== null)
      .map((m) => ({ difficulty: difficultySchema.parse(m.difficulty), solidity: m.solidity! })),
  };
}

/** A reply and the question after it are saved together or not at all, and only by the call that owns the interview. */
export async function saveLiveTurn(sessionId: string, callId: string, turn: LiveTurn): Promise<void> {
  const { answer, question, state, ended } = turn;
  await db().$transaction(async (tx) => {
    const row = await tx.interviewSession.findUnique({ where: { id: sessionId }, select: { topics: true } });
    const claimed = await tx.interviewSession.updateMany({
      where: { id: sessionId, realtimeCallId: callId, status: "IN_PROGRESS" },
      data: {
        version: { increment: 1 },
        topicIndex: state.topicIndex,
        currentTopic: (row?.topics as { title: string }[] | undefined)?.[state.topicIndex]?.title,
        followUpCount: state.asked.length,
        difficulty: state.difficulty,
        clarifications: state.clarifications,
        introduced: state.introduced,
        ...(ended && { endedAt: new Date() }),
      },
    });
    if (claimed.count === 0) throw new Error("Another connection has taken over this interview");

    const last = await tx.message.aggregate({ where: { sessionId }, _max: { sequence: true } });
    let sequence = (last._max.sequence ?? -1) + 1;
    if (answer) {
      const { durationMs: audioDurationMs, ...telemetry } = answer.telemetry;
      const { skipped = false, ...tested } = answer.tested ?? {};
      await tx.message.create({
        data: {
          sessionId,
          role: "CANDIDATE",
          sequence: sequence++,
          content: answer.content,
          transcriptSource: "openai_realtime",
          audioDurationMs,
          ...telemetry,
          skipped,
          ...tested,
        },
      });
    }
    if (question) {
      await tx.message.create({
        data: {
          sessionId,
          role: "AI",
          sequence,
          content: question,
          wordCount: countWords(question),
          transcriptSource: "openai_realtime",
        },
      });
    }
  });
}
