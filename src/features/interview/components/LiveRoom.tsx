"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { continueWithout, fetchSession, finishInterview } from "@/features/interview/client";
import { TopicProgress } from "@/features/interview/components/TopicProgress";
import { TranscriptPanel } from "@/features/interview/components/TranscriptPanel";
import type { FallbackMode, SessionView, TransportMode } from "@/features/interview/schemas";
import { Scorecard } from "@/features/position/components/Scorecard";
import { roleName, roundName } from "@/features/position/format";
import { VoiceOrb } from "@/features/voice/components/VoiceOrb";
import { RealtimeCall, type CallEvent } from "@/features/voice/realtimeCall";
import { Brand } from "@/shared/ui/Brand";

type Phase = "lobby" | "connecting" | "live" | "reconnecting" | "down" | "grading" | "ungraded";

type Props = {
  initialSession: SessionView;
  transports: Record<TransportMode, boolean>;
  /** The interview goes on without the live call. */
  onFallback: (session: SessionView) => void;
};

const MAX_RECONNECTS = 3;
const POLL_MS = 5000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The live interview: two voices and what they say. The server runs it, so this page only connects and shows. */
export function LiveRoom({ initialSession, transports, onFallback }: Props) {
  const router = useRouter();
  const { id } = initialSession;
  const [session, setSession] = useState(initialSession);
  const [phase, setPhase] = useState<Phase>(initialSession.endedAt ? "ungraded" : "lobby");
  const [problem, setProblem] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(true);
  const [speaking, setSpeaking] = useState({ interviewer: false, candidate: false });
  /** What the interviewer is saying now, as it is said. */
  const [caption, setCaption] = useState({ responseId: "", text: "" });
  /** What the candidate has said since the last saved message. */
  const [unsaved, setUnsaved] = useState("");
  const [liveSince, setLiveSince] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);

  const call = useRef<RealtimeCall>(null);
  const drops = useRef(0);
  const finishing = useRef(false);
  const saved = useRef(initialSession.messages.length);

  const finish = useCallback(async () => {
    if (finishing.current) return;
    finishing.current = true;
    setPhase("grading");
    setProblem(null);
    // The line stays open until the server has the last words and hangs up.
    call.current?.silence();
    try {
      await finishInterview(id);
      call.current?.close();
      router.push(`/report/${id}`);
    } catch (e) {
      call.current?.close();
      finishing.current = false;
      setProblem((e as Error).message);
      const latest = await fetchSession(id).catch(() => null);
      if (latest) setSession(latest);
      // With nothing to score yet, going back to the interview is the only useful thing left.
      setPhase(latest && !latest.endedAt && latest.answered === 0 ? "down" : "ungraded");
    }
  }, [id, router]);

  const refresh = useCallback(async () => {
    const latest = await fetchSession(id).catch(() => null);
    if (!latest || finishing.current) return latest;
    if (latest.messages.length > saved.current) setUnsaved("");
    saved.current = latest.messages.length;
    setSession(latest);
    if (latest.status === "COMPLETED") router.push(`/report/${id}`);
    else if (latest.endedAt) void finish();
    return latest;
  }, [finish, id, router]);

  function show(event: CallEvent) {
    switch (event.type) {
      case "interviewer_text":
        return setCaption((c) => ({
          responseId: event.responseId,
          text: c.responseId === event.responseId ? c.text + event.delta : event.delta,
        }));
      case "interviewer_speaking":
        setSpeaking((s) => ({ ...s, interviewer: event.speaking }));
        if (!event.speaking) void refresh();
        return;
      case "candidate_speaking":
        return setSpeaking((s) => ({ ...s, candidate: event.speaking }));
      case "candidate_text":
        return setUnsaved((text) => `${text} ${event.text}`.trim());
      case "turn_over":
        return void refresh();
    }
  }

  async function connect(next: "connecting" | "reconnecting") {
    setPhase(next);
    setProblem(null);
    call.current?.close();
    const current: RealtimeCall = new RealtimeCall(id, {
      onLive: (limit) => {
        drops.current = 0;
        setMinutes(limit);
        setLiveSince((since) => since ?? Date.now());
        setPhase("live");
      },
      onEvent: show,
      onLost: () => void recover(),
    });
    call.current = current;
    try {
      await current.start(muted);
    } catch (e) {
      if (call.current !== current) return;
      setProblem((e as Error).message);
      setPhase("down");
    }
  }

  /** Either the interview ended and the server hung up, or the line dropped. */
  async function recover() {
    setSpeaking({ interviewer: false, candidate: false });
    if (finishing.current) return;
    setPhase("reconnecting");
    // Gives the server a moment to save what it heard last.
    await wait(1000 * ++drops.current);
    const latest = await refresh();
    if (finishing.current || latest?.status === "COMPLETED") return;
    if (drops.current > MAX_RECONNECTS) {
      setProblem("The call keeps dropping. Your answers so far are saved.");
      setPhase("down");
      return;
    }
    await connect("reconnecting");
  }

  async function fallBack(mode: FallbackMode) {
    call.current?.close();
    setProblem(null);
    setPhase("connecting");
    try {
      onFallback(await continueWithout(id, mode));
    } catch (e) {
      setProblem((e as Error).message);
      setPhase("down");
    }
  }

  function toggleMute() {
    call.current?.setMuted(!muted);
    setMuted(!muted);
  }

  useEffect(() => () => call.current?.close(), []);
  useEffect(() => {
    if (phase !== "live") return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [phase, refresh]);

  const inCall = phase === "live" || phase === "connecting" || phase === "reconnecting";
  /** Over before any question was answered, so there will never be a report. */
  const unscorable = session.endedAt !== null && session.answered === 0;
  const lastQuestion = session.messages.findLast((m) => m.role === "AI")?.content ?? "";

  return (
    <div className="room flex min-h-dvh flex-col bg-room text-room-text lg:h-dvh">
      <header className="flex items-center justify-between gap-4 border-b border-room-line px-5 py-4 sm:px-8">
        <Brand />
        <div className="flex items-center gap-4">
          {liveSince !== null && inCall && <Clock since={liveSince} minutes={minutes} />}
          <StatusPill phase={phase} />
        </div>
      </header>

      {phase === "lobby" ? (
        <LiveLobby session={session} onBegin={() => void connect("connecting")} />
      ) : phase === "grading" ? (
        <Centered title="Writing your report">
          <p role="status" className="text-room-muted">
            Scoring each answer against what the job needs. This can take up to a minute.
          </p>
        </Centered>
      ) : phase === "ungraded" || phase === "down" ? (
        <Centered
          title={
            unscorable
              ? "This interview is over"
              : phase === "ungraded"
                ? "Your interview is saved"
                : "We lost the call"
          }
        >
          {unscorable && (
            <p className="text-room-muted">It ended before you answered a question, so there is nothing to score.</p>
          )}
          {problem && !unscorable && (
            <p role="alert" className="text-room-text">
              {problem}
            </p>
          )}
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {unscorable ? null : phase === "ungraded" ? (
              <button onClick={() => void finish()} className={primary}>
                {problem ? "Try again" : "Write my report"}
              </button>
            ) : (
              <button
                onClick={() => {
                  drops.current = 0;
                  void connect("connecting");
                }}
                className={primary}
              >
                Reconnect
              </button>
            )}
            {session.endedAt ? (
              <Link href="/" className={unscorable ? primary : secondary}>
                Start a new interview
              </Link>
            ) : (
              <>
                {phase === "ungraded" && (
                  <button onClick={() => void connect("connecting")} className={secondary}>
                    Back to the interview
                  </button>
                )}
                {transports.deepgram_stt && (
                  <button onClick={() => void fallBack("deepgram_stt")} className={secondary}>
                    Record answers instead
                  </button>
                )}
                <button onClick={() => void fallBack("text_demo")} className={secondary}>
                  Continue by typing
                </button>
                {phase === "down" && session.answered > 0 && (
                  <button onClick={() => void finish()} className={secondary}>
                    End &amp; grade interview
                  </button>
                )}
              </>
            )}
          </div>
        </Centered>
      ) : (
        <main className={`grid min-h-0 flex-1 ${transcriptOpen ? "lg:grid-cols-[1fr_24rem]" : ""}`}>
          <div className="flex min-h-0 flex-col overflow-y-auto px-5 py-8 sm:px-12">
            <TopicProgress {...session} />
            <div className="my-auto py-10">
              <div className="flex justify-center gap-6 sm:gap-20">
                <VoiceOrb
                  name="Interviewer"
                  tone="mint"
                  active={speaking.interviewer}
                  status={phase !== "live" ? "Joining" : speaking.interviewer ? "Speaking" : "Listening"}
                  level={() => call.current?.level("interviewer") ?? 0}
                />
                <VoiceOrb
                  name="You"
                  tone="marker"
                  active={speaking.candidate && !muted}
                  status={muted ? "Muted" : speaking.candidate ? "Speaking" : "Mic on"}
                  level={() => (muted ? 0 : (call.current?.level("candidate") ?? 0))}
                />
              </div>
              <h1
                aria-live="off"
                className="mx-auto mt-10 min-h-24 max-w-2xl text-center font-display text-xl leading-snug font-semibold sm:text-2xl"
              >
                {phase === "live" ? caption.text || lastQuestion : "Connecting you to your interviewer…"}
              </h1>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button onClick={toggleMute} aria-pressed={muted} className={muted ? alert : secondary}>
                {muted ? "Unmute" : "Mute"}
              </button>
              <button
                onClick={() => setTranscriptOpen(!transcriptOpen)}
                aria-expanded={transcriptOpen}
                aria-controls="transcript"
                className={secondary}
              >
                {transcriptOpen ? "Hide transcript" : "Show transcript"}
              </button>
              <button
                onClick={() => void finish()}
                disabled={session.answered === 0}
                title={session.answered === 0 ? "Answer a question after your introduction first" : undefined}
                className={primary}
              >
                End &amp; grade interview
              </button>
            </div>
          </div>
          <div
            id="transcript"
            hidden={!transcriptOpen}
            className={
              transcriptOpen
                ? "flex max-h-[32rem] min-h-0 flex-col border-t border-room-line bg-room-raised lg:max-h-none lg:border-t-0 lg:border-l"
                : undefined
            }
          >
            <TranscriptPanel messages={session.messages} live={unsaved ? { final: unsaved, interim: "" } : null} />
          </div>
        </main>
      )}
    </div>
  );
}

const button = "rounded-xl px-6 py-3.5 font-semibold transition-colors disabled:opacity-40";
const primary = `${button} bg-mint text-room hover:opacity-90`;
const secondary = `${button} border border-room-line hover:bg-room-raised`;
const alert = `${button} bg-marker text-ink`;

const PILLS: Partial<Record<Phase, { label: string; dot: string }>> = {
  connecting: { label: "Connecting…", dot: "bg-marker animate-breathe" },
  live: { label: "Live · WebRTC", dot: "bg-mint" },
  reconnecting: { label: "Reconnecting", dot: "bg-marker animate-breathe" },
  down: { label: "Disconnected", dot: "bg-red-400" },
};

function StatusPill({ phase }: { phase: Phase }) {
  const pill = PILLS[phase];
  return (
    <p role="status">
      {pill && (
        <span className="inline-flex items-center gap-2 rounded-full border border-room-line px-3 py-1.5 text-sm font-semibold whitespace-nowrap">
          <span aria-hidden="true" className={`size-2 rounded-full ${pill.dot}`} />
          {pill.label}
        </span>
      )}
    </p>
  );
}

function Clock({ since, minutes }: { since: number; minutes: number | null }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <p className="hidden text-sm text-room-muted tabular-nums sm:block">
      <span className="sr-only">Time so far: </span>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      {minutes !== null && ` of up to ${minutes} min`}
    </p>
  );
}

function Centered({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-5 py-16 text-center">
      <h1 className="mb-4 font-display text-4xl font-bold tracking-tight">{title}</h1>
      {children}
    </main>
  );
}

function LiveLobby({ session, onBegin }: { session: SessionView; onBegin: () => void }) {
  const resuming = session.messages.length > 1;
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto grid w-full max-w-6xl items-start gap-12 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_26rem] lg:py-16">
        <div className="max-w-xl">
          <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
            {resuming ? "Pick up where you left off" : "Ready when you are"}
          </h1>
          <p className="mt-4 text-lg text-room-muted">
            {roleName(session.position)}. {roundName(session.position)}, {session.topics.length} topics.
          </p>
          <ul className="mt-8 space-y-4 text-room-muted">
            <li>
              <strong className="text-room-text">Just talk.</strong> It&apos;s a live conversation, so take your time,
              interrupt, or ask for a question to be put another way. None of that costs marks.
            </li>
            <li>
              <strong className="text-room-text">It adapts.</strong> Questions start with the basics and get harder
              while you&apos;re doing well.
              {!session.introduced && " You'll introduce yourself first, which isn't scored."}
            </li>
            {session.repos.length > 0 && (
              <li>
                <strong className="text-room-text">Know your projects.</strong> You may be asked about{" "}
                {session.repos.map((r) => r.name).join(", ")}.
              </li>
            )}
            <li>
              <strong className="text-room-text">Wear headphones if you can.</strong> Your voice goes to OpenAI for the
              conversation, and the transcript is saved here for your report.
            </li>
          </ul>
          <button
            onClick={onBegin}
            className="mt-9 rounded-xl bg-mint px-8 py-4 text-lg font-semibold text-room hover:opacity-90"
          >
            {resuming ? "Rejoin interview" : "Start talking"}
          </button>
        </div>
        <Scorecard profile={session.roleProfile} />
      </div>
    </main>
  );
}
