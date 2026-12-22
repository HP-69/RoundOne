import {
  advance,
  stepDue,
  type LiveState,
  type LiveStep,
  type Tested,
} from "@/features/interview/domain/liveInterview";
import { countFillerWords, countWords, type AnswerTelemetry } from "@/features/interview/domain/telemetry";
import { log } from "@/server/observability/logger";
import { functionCall, spokenText, type RealtimeEvent, type RealtimeResponse } from "@/server/realtime/events";
import {
  askAgain,
  ASSESS_TOOL,
  assessmentSchema,
  assessTool,
  directionFor,
  KEEP_LISTENING,
  liveInstructions,
  sayExactly,
  type Assessment,
  type LiveContext,
} from "./instructions";
import type { TranscriptLine } from "@/features/interview/llm/port";

export type LiveAnswer = { content: string; telemetry: AnswerTelemetry; tested: Tested | null };
export type LiveTurn = {
  /** Null when the interviewer speaks without a reply before it. */
  answer: LiveAnswer | null;
  /** Null when the call ended before the next question was asked. */
  question: string | null;
  state: LiveState;
  /** The interview is over, so there will be no more turns. */
  ended: boolean;
};

export type EndReason = "finished" | "stopped" | "replaced" | "tampered" | "failed" | "dropped";

export type ConductorDeps = {
  send(event: Record<string, unknown>): void;
  /** Saves one turn whole. Rejects if this call no longer owns the interview. */
  save(turn: LiveTurn): Promise<void>;
  /** Called exactly once, after everything heard has been saved. */
  onEnd(reason: EndReason): void;
  context: LiveContext;
  state: LiveState;
  transcript: TranscriptLine[];
  limitMs: number;
  now?: () => number;
  randomId?: () => string;
};

/** One stretch of speech, as the voice detector cut it. An answer can be several. */
type Segment = { itemId: string; startMs: number; endMs: number; latencyMs: number | null };

type Reply = "answer" | "clarification" | "skip" | "stop";
/** The verdict on the first `count` segments, in case what follows them turns out to be only noise. */
type Judged = { count: number; kind: Reply; solidity: Assessment["solidity"]; settled: boolean };

/** What has been decided but not saved, because the candidate has not heard the next question yet. */
type PendingTurn = {
  step: LiveStep;
  heard: Judged | null;
  before: LiveState;
  after: LiveState;
  segments: Segment[];
  tested: Tested | null;
  closing: boolean;
  question: string | null;
  audibleSince: number | null;
};

/** Spoken over sooner than this, the interviewer has cut in on an unfinished answer, not asked anything. */
const HEARD_AFTER_MS = 1200;
/** "Let me think" followed by this much silence is treated as the whole answer. */
const UNFINISHED_WAIT_MS = 9000;
const TRANSCRIPT_WAIT_MS = 8000;
/** Starts without the browser's signal, in case it never comes. */
const BROWSER_WAIT_MS = 5000;
const CONFIGURE_WAIT_MS = 10_000;
/** The goodbye should have been heard by now, whether or not we were told. */
const GOODBYE_MS = 15_000;
/** After the time limit, how long a goodbye may take before the line is cut. */
const OVERTIME_MS = 60_000;
const MAX_FAILURES = 3;
const INAUDIBLE = "(inaudible)";
const REPEAT = "A noise cut you off. Ask your last question again in the same words, without apologising at length.";

const SOLIDITY = { missing: 1, thin: 2, good: 3 } as const;

/**
 * Runs one live call from the server. The voice model talks and listens; this decides when it speaks and what about.
 * After each reply the model must report what it heard, `advance` picks the next step, and the model is told to say it.
 * A reply and the question after it are saved together, as in the turn-based interview.
 */
export class Conductor {
  private state: LiveState;
  private readonly instructions: string;
  private readonly now: () => number;
  private readonly randomId: () => string;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  private configured = false;
  private browserReady = false;
  private started = false;
  private ending = false;
  private timeUp = false;
  private failures = 0;

  /** Responses asked for and not yet begun. Each marker is good once, so a copied one is recognised. */
  private readonly expected = new Map<string, "assess" | "speak">();
  private active: { id: string; purpose: "assess" | "speak" } | null = null;
  private assessWhenIdle = false;
  /** Conversation items this server added. Anything else of that kind came from the browser. */
  private readonly ownItems = new Set<string>();

  private speaking = false;
  private questionEndedAt: number | null = null;
  private segments: Segment[] = [];
  private judged: Judged | null = null;
  private pending: PendingTurn | null = null;
  /** The interviewer was cut off, and nobody has said anything since. */
  private interrupted = false;
  /** Something that still has to be said, because it was cut off before anyone heard it. */
  private unsaid: { after: LiveState; step: LiveStep } | null = null;
  private readonly transcripts = new Map<string, string>();
  private readonly waiting = new Map<string, () => void>();
  private writes: Promise<void> = Promise.resolve();

  constructor(private readonly deps: ConductorDeps) {
    this.state = deps.state;
    this.instructions = liveInstructions(deps.context, deps.transcript);
    this.now = deps.now ?? Date.now;
    this.randomId = deps.randomId ?? (() => crypto.randomUUID().replaceAll("-", "").slice(0, 24));
    this.deps.send({
      type: "session.update",
      session: { type: "realtime", instructions: this.instructions, tools: [assessTool], tool_choice: "auto" },
    });
    this.after("configure", CONFIGURE_WAIT_MS, () => void this.end("failed"));
    this.after("limit", deps.limitMs, () => this.outOfTime());
  }

  handle(event: RealtimeEvent) {
    if (this.ending) {
      // Last words can still arrive while the interview is being wrapped up.
      if (event.type === "conversation.item.input_audio_transcription.completed")
        this.heard(event.item_id, event.transcript);
      if (event.type === "conversation.item.input_audio_transcription.failed") this.heard(event.item_id, "");
      return;
    }
    switch (event.type) {
      case "session.created":
        return;
      case "session.updated":
        return this.checkSettings(event.session);
      case "conversation.item.added":
        return this.checkItem(event.item);
      case "input_audio_buffer.cleared":
        // The browser clears its empty buffer as soon as it can hear us.
        this.browserReady = true;
        return this.start();
      case "input_audio_buffer.speech_started":
        return this.speechStarted(event.item_id, event.audio_start_ms);
      case "input_audio_buffer.speech_stopped":
        this.speaking = false;
        return this.segmentEnded(event.item_id, event.audio_end_ms);
      case "input_audio_buffer.committed":
        this.speaking = false;
        if (!this.segments.some((s) => s.itemId === event.item_id))
          this.segments.push({ itemId: event.item_id, startMs: 0, endMs: 0, latencyMs: null });
        return this.assess();
      case "conversation.item.input_audio_transcription.completed":
        return this.heard(event.item_id, event.transcript);
      case "conversation.item.input_audio_transcription.failed":
        return this.heard(event.item_id, "");
      case "output_audio_buffer.started":
        if (this.pending) this.pending.audibleSince ??= this.now();
        return;
      case "output_audio_buffer.stopped":
        this.questionEndedAt = this.now();
        if (this.pending?.closing) void this.end("finished");
        else this.commit();
        return;
      case "output_audio_buffer.cleared":
        this.questionEndedAt = this.now();
        this.interrupted = true;
        if (this.pending?.closing) void this.end("finished");
        return;
      case "response.created":
        return this.responseCreated(event.response);
      case "response.done":
        return this.responseDone(event.response);
      case "error":
        // Codes only: messages can quote the conversation.
        log.warn("realtime.error_event", { code: event.error.code ?? event.error.type });
        return this.requestRefused(event.error.event_id ?? "");
    }
  }

  /** The candidate pressed End. Whatever they have said so far is kept. */
  stop(): Promise<void> {
    return this.end("stopped");
  }

  /** The same interview was opened somewhere else. */
  replace(): Promise<void> {
    return this.end("replaced");
  }

  /** The connection to the call is gone. */
  dropped(): Promise<void> {
    return this.end(this.pending?.closing ? "finished" : "dropped");
  }

  /* ---------- Guarding the call ---------- */

  /** The browser shares this call and could try to rewrite our instructions. We only ever set them once. */
  private checkSettings({ instructions, tools }: Extract<RealtimeEvent, { type: "session.updated" }>["session"]) {
    const same = squash(instructions ?? "") === squash(this.instructions);
    const ours = same && tools?.length === 1 && tools[0].name === ASSESS_TOOL;
    if (!ours) return this.tampered("settings");
    if (this.configured) return;
    this.configured = true;
    this.cancel("configure");
    this.after("browser", BROWSER_WAIT_MS, () => {
      this.browserReady = true;
      this.start();
    });
    this.start();
  }

  /** Candidates speak. Typed messages, system messages and function results can only come from us. */
  private checkItem(item: Extract<RealtimeEvent, { type: "conversation.item.added" }>["item"]) {
    const typed = item.role === "user" && item.content?.some((part) => part.type === "input_text");
    if (!typed && item.role !== "system" && item.type !== "function_call_output") return;
    if (!this.ownItems.delete(item.id)) this.tampered("item");
  }

  private tampered(what: string) {
    log.warn("realtime.tampered", { what });
    void this.end("tampered");
  }

  /* ---------- Speaking ---------- */

  private start() {
    if (this.started || !this.configured || !this.browserReady) return;
    this.started = true;
    this.cancel("browser");
    const { transcript } = this.deps;
    const last = transcript.at(-1);
    if (last?.role === "AI") {
      // Already saved, so there is nothing to keep when it has been said.
      this.say(transcript.length === 1 ? sayExactly(last.content) : askAgain(last.content));
    } else {
      this.decide(this.state, stepDue(this.state), null);
    }
  }

  private direct(text: string, callId?: string) {
    const id = `srv_${this.randomId()}`;
    this.ownItems.add(id);
    this.deps.send({
      type: "conversation.item.create",
      item: callId
        ? { id, type: "function_call_output", call_id: callId, output: JSON.stringify({ direction: text }) }
        : { id, type: "message", role: "system", content: [{ type: "input_text", text }] },
    });
  }

  private respond(purpose: "assess" | "speak") {
    const marker = this.randomId();
    this.expected.set(marker, purpose);
    if (purpose === "speak") this.interrupted = false;
    this.deps.send({
      type: "response.create",
      event_id: marker,
      response: {
        metadata: { marker },
        ...(purpose === "assess"
          ? { output_modalities: ["text"], tool_choice: { type: "function", name: ASSESS_TOOL } }
          : { tool_choice: "none" }),
      },
    });
  }

  /** OpenAI turned down one of our requests, so it will never begin. */
  private requestRefused(marker: string) {
    const purpose = this.expected.get(marker);
    if (!purpose) return;
    this.expected.delete(marker);
    if (++this.failures >= MAX_FAILURES) return void this.end("failed");
    if (purpose === "speak") this.respond("speak");
    else this.assess();
  }

  private say(direction: string, callId?: string) {
    this.direct(direction, callId);
    this.respond("speak");
  }

  /** Holds the decision until the candidate has heard what it led to. */
  private decide(
    after: LiveState,
    step: LiveStep,
    tested: Tested | null,
    callId?: string,
    heard: Judged | null = null,
  ) {
    this.pending = {
      step,
      heard,
      before: this.state,
      after,
      segments: this.segments,
      tested,
      closing: step.mode === "closing",
      question: null,
      audibleSince: null,
    };
    this.segments = [];
    this.judged = null;
    this.unsaid = null;
    this.state = after;
    this.say(directionFor(step, this.deps.context), callId);
  }

  /** They were still answering: forget the decision and let them finish. */
  private rollBack(turn: PendingTurn) {
    this.cancel("commit");
    this.cancel("goodbye");
    this.pending = null;
    this.state = turn.before;
    this.judged = turn.heard;
    if (!turn.heard) this.unsaid = turn;
    this.segments = [...turn.segments, ...this.segments];
  }

  private responseCreated({ id, metadata }: RealtimeResponse) {
    const marker = metadata?.marker ?? "";
    const purpose = this.expected.get(marker);
    if (!purpose) {
      this.deps.send({ type: "response.cancel", response_id: id });
      return this.tampered("response");
    }
    this.expected.delete(marker);
    this.active = { id, purpose };
    // They started talking in the moment between asking for this and getting it.
    if (this.speaking) this.deps.send({ type: "response.cancel", response_id: id });
  }

  private responseDone(response: RealtimeResponse) {
    if (this.active?.id !== response.id) return;
    const { purpose } = this.active;
    this.active = null;
    if (response.status === "failed" && ++this.failures >= MAX_FAILURES) return void this.end("failed");
    if (response.status === "completed") this.failures = 0;
    if (purpose === "assess") this.assessed(response);
    else this.spoken(response);
    if (this.assessWhenIdle && !this.active) this.assess();
  }

  private spoken(response: RealtimeResponse) {
    const turn = this.pending;
    if (response.status === "failed") return this.respond("speak");
    if (!turn) return;
    turn.question = spokenText(response) || null;
    if (turn.closing) {
      const heardOut = response.status === "cancelled" ? 0 : GOODBYE_MS;
      return this.after("goodbye", heardOut, () => void this.end("finished"));
    }
    if (!turn.question) {
      this.interrupted = true;
      return this.rollBack(turn);
    }
    // Cut off, or spoken over while the last of it was being written.
    if (response.status === "cancelled" || this.speaking) return this.settle(turn);
    this.after("commit", HEARD_AFTER_MS, () => this.commit());
  }

  /* ---------- Listening ---------- */

  private speechStarted(itemId: string, startMs: number) {
    this.speaking = true;
    this.cancel("unfinished");
    // Nothing said over the goodbye reopens the interview.
    if (this.pending?.closing) return;
    if (this.pending?.question) this.settle(this.pending);
    const latencyMs = this.questionEndedAt === null ? null : Math.max(0, this.now() - this.questionEndedAt);
    this.segments.push({ itemId, startMs, endMs: startMs, latencyMs });
  }

  /** They spoke over a question: it either counts as asked, or was never really heard. */
  private settle(turn: PendingTurn) {
    const audible = turn.audibleSince !== null && this.now() - turn.audibleSince >= HEARD_AFTER_MS;
    if (audible) this.commit();
    else this.rollBack(turn);
  }

  private segmentEnded(itemId: string, endMs: number) {
    const segment = this.segments.find((s) => s.itemId === itemId);
    if (segment) segment.endMs = Math.max(segment.startMs, endMs);
  }

  /** Asks the model what it just heard, once it is free. */
  private assess() {
    if (this.pending?.closing) return;
    this.assessWhenIdle = this.active !== null || this.expected.size > 0;
    if (this.assessWhenIdle || this.speaking || this.segments.length === 0) return;
    this.commit();
    this.respond("assess");
  }

  private assessed(response: RealtimeResponse) {
    const call = functionCall(response, ASSESS_TOOL);
    const callId = call?.call_id;
    // Talking again already: wait, and judge the whole answer.
    if (this.speaking || this.assessWhenIdle || response.status === "cancelled") {
      if (callId) this.direct(KEEP_LISTENING, callId);
      if (!this.speaking) this.assessWhenIdle = true;
      return;
    }
    const { kind, solidity } = readAssessment(call?.arguments);
    if (kind === "not_speech") return this.noise(callId);
    if (kind === "unfinished") {
      if (callId) this.direct(KEEP_LISTENING, callId);
      return this.waitForMore({ count: this.segments.length, kind: "answer", solidity, settled: false });
    }
    this.reply(kind, solidity, callId);
  }

  private waitForMore(judged: Judged) {
    this.judged = judged;
    this.after("unfinished", UNFINISHED_WAIT_MS, () => this.reply(judged.kind, judged.solidity));
  }

  /** Drops the noise and goes back to whatever it got in the way of. */
  private noise(callId?: string) {
    const { judged, unsaid } = this;
    this.segments = this.segments.slice(0, judged?.count ?? 0);
    if (judged?.settled) return this.reply(judged.kind, judged.solidity, callId);
    if (unsaid) return this.decide(unsaid.after, unsaid.step, null, callId);
    if (judged || !this.interrupted) {
      if (callId) this.direct(KEEP_LISTENING, callId);
      return judged ? this.waitForMore(judged) : undefined;
    }
    this.say(REPEAT, callId);
  }

  private reply(kind: Reply, solidity: Assessment["solidity"], callId?: string) {
    const { context } = this.deps;
    const { state, step, tested } = advance(
      this.state,
      { kind, solidity: SOLIDITY[solidity] },
      { topicCount: context.topics.length, level: context.position.level },
    );
    const judged: Judged = { count: this.segments.length, kind, solidity, settled: true };
    this.decide(state, this.timeUp ? { mode: "closing" } : step, tested, callId, judged);
  }

  private heard(itemId: string, transcript: string) {
    this.transcripts.set(itemId, transcript.trim());
    this.waiting.get(itemId)?.();
  }

  private outOfTime() {
    this.timeUp = true;
    this.after("overtime", OVERTIME_MS, () => void this.end("finished"));
    // Someone who is talking, or being answered, gets to finish. Their reply then leads to the goodbye.
    const busy = this.speaking || this.active || this.expected.size > 0 || this.pending || this.segments.length > 0;
    if (!busy && this.started) this.decide(this.state, { mode: "closing" }, null);
  }

  /* ---------- Saving ---------- */

  private commit() {
    const turn = this.pending;
    if (!turn?.question) return;
    this.cancel("commit");
    this.pending = null;
    this.write(turn.segments, turn.tested, turn.question, turn.after, false);
  }

  private write(segments: Segment[], tested: Tested | null, question: string | null, state: LiveState, ended: boolean) {
    this.writes = this.writes.then(async () => {
      const answer = segments.length ? await this.answerFrom(segments, tested) : null;
      await this.deps.save({ answer, question, state, ended });
    });
    this.writes.catch((error) => {
      if (this.ending) return;
      log.error("realtime.save_failed", { error });
      void this.end("failed");
    });
  }

  private async answerFrom(segments: Segment[], tested: Tested | null): Promise<LiveAnswer> {
    await Promise.all(segments.map((s) => this.transcriptOf(s.itemId)));
    const content = segments
      .map((s) => this.transcripts.get(s.itemId))
      .filter(Boolean)
      .join(" ");
    segments.forEach((s) => this.transcripts.delete(s.itemId));
    const durationMs = segments[segments.length - 1].endMs - segments[0].startMs;
    return {
      content: content || INAUDIBLE,
      telemetry: {
        wordCount: countWords(content),
        fillerWordCount: countFillerWords(content),
        durationMs: content && durationMs > 0 ? durationMs : null,
        responseLatencyMs: segments[0].latencyMs,
      },
      // What nobody could make out cannot be scored.
      tested: content ? tested : null,
    };
  }

  private transcriptOf(itemId: string): Promise<void> {
    if (this.transcripts.has(itemId)) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, TRANSCRIPT_WAIT_MS);
      this.waiting.set(itemId, () => {
        clearTimeout(timer);
        this.waiting.delete(itemId);
        resolve();
      });
    });
  }

  private async end(reason: EndReason): Promise<void> {
    if (this.ending) {
      await this.writes.catch(() => undefined);
      return;
    }
    this.ending = true;
    for (const name of [...this.timers.keys()]) this.cancel(name);

    const turn = this.pending;
    this.pending = null;
    if (turn && (turn.segments.length || turn.question)) {
      this.write(turn.segments, turn.tested, turn.question, turn.after, reason === "finished");
    } else if (reason === "stopped" && this.segments.length) {
      // They pressed End while answering. The answer counts, although nothing will follow it.
      const { topicIndex, difficulty, introduced } = this.state;
      if (this.speaking) this.deps.send({ type: "input_audio_buffer.commit" });
      const tested: Tested | null = introduced ? { topicIndex, difficulty, solidity: 2, skipped: false } : null;
      this.write(this.segments, tested, null, { ...this.state, introduced: true }, false);
    } else if (reason === "finished") {
      this.write([], null, null, this.state, true);
    }
    await this.writes.catch((error) => log.error("realtime.save_failed", { error }));
    this.deps.onEnd(reason);
  }

  private after(name: string, ms: number, run: () => void) {
    this.cancel(name);
    this.timers.set(
      name,
      setTimeout(() => {
        this.timers.delete(name);
        run();
      }, ms),
    );
  }

  private cancel(name: string) {
    clearTimeout(this.timers.get(name));
    this.timers.delete(name);
  }
}

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

function readAssessment(json: string | undefined): Assessment {
  try {
    return assessmentSchema.parse(JSON.parse(json ?? ""));
  } catch {
    // An unreadable report should not cost the candidate their turn.
    return { kind: "answer", solidity: "thin" };
  }
}
