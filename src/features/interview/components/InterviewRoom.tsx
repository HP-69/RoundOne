"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Brand } from "@/shared/ui/Brand";
import { Lobby, type AnswerMode } from "@/features/interview/components/Lobby";
import { TextAnswer } from "@/features/interview/components/TextAnswer";
import { TopicProgress } from "@/features/interview/components/TopicProgress";
import { TranscriptPanel, type LiveTranscript } from "@/features/interview/components/TranscriptPanel";
import { VoiceRecorder } from "@/features/voice/components/VoiceRecorder";
import { fetchSession, sendTurn } from "@/features/interview/client";
import { RequestError } from "@/shared/lib/http";
import type { SessionView, SpeechTiming, TurnRequest } from "@/features/interview/schemas";
import { roleName } from "@/features/position/format";
import { BrowserSpeechOutput } from "@/features/voice/speechOutput";

const LONG_QUESTION = 160;

type Asked = { questionId: string; endedAt: number };

export function InterviewRoom({
  initialSession,
  voiceAvailable,
  fellBack = false,
}: {
  initialSession: SessionView;
  voiceAvailable: boolean;
  /** This started as a live call. */
  fellBack?: boolean;
}) {
  const router = useRouter();
  const [session, setSession] = useState(initialSession);
  const [joined, setJoined] = useState(false);
  const [mode, setMode] = useState<AnswerMode>("text");
  const [readAloud, setReadAloud] = useState(true);
  /** The last question that has finished being read out. */
  const [replays, setReplays] = useState(0);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [draft, setDraft] = useState("");
  const [live, setLive] = useState<LiveTranscript | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<TurnRequest["action"] | null>(null);
  const [failed, setFailed] = useState<{ request: TurnRequest; message: string } | null>(null);
  const [speaker] = useState(() => new BrowserSpeechOutput());
  const speakNext = useRef(true);

  const question = session.messages[session.messages.length - 1];
  const speaking = joined && asked?.questionId !== question.id;

  useEffect(() => {
    speakNext.current = readAloud;
  }, [readAloud]);

  useEffect(() => {
    if (!joined) return;
    let current = true;
    void (speakNext.current ? speaker.speak(question.content) : Promise.resolve()).then(() => {
      if (current) setAsked({ questionId: question.id, endedAt: performance.now() });
    });
    return () => {
      current = false;
      speaker.stop();
    };
  }, [joined, question.id, question.content, speaker, replays]);

  async function submit(request: TurnRequest) {
    setSubmitting(request.action);
    setFailed(null);
    setNotice(null);
    try {
      const next = await sendTurn(request).catch((e: unknown) => {
        // Another tab, or a retry whose first attempt got through, already moved on: catch up.
        if (e instanceof RequestError && e.status === 409) return fetchSession(session.id);
        throw e;
      });
      if (next.status === "COMPLETED") {
        speaker.stop();
        router.push(`/report/${next.id}`);
        return;
      }
      setDraft("");
      setLive(null);
      setSession(next);
      setSubmitting(null);
    } catch (e) {
      setFailed({ request, message: (e as Error).message });
      setSubmitting(null);
    }
  }

  const answer = (text: string, speech?: SpeechTiming) =>
    submit({ action: "answer", sessionId: session.id, questionId: question.id, answer: text, speech });

  function useText(heard: string, reason?: string) {
    setMode("text");
    setLive(null);
    setDraft((current) => current || heard);
    setNotice(
      reason ? `${reason} You can keep going by typing.${heard ? " What we heard so far is below." : ""}` : null,
    );
  }

  function repeatQuestion() {
    setAsked(null);
    setLive(null);
    setReplays((n) => n + 1);
  }

  function toggleReadAloud() {
    if (readAloud) speaker.stop();
    setReadAloud(!readAloud);
  }

  return (
    <div className="room flex min-h-dvh flex-col bg-room text-room-text lg:h-dvh">
      <header className="flex items-center justify-between gap-4 border-b border-room-line px-5 py-4 sm:px-8">
        <div className="flex items-center gap-4">
          <Brand />
          {fellBack && (
            <span className="rounded-full border border-room-line px-3 py-1 text-sm font-semibold text-room-muted">
              Fallback
            </span>
          )}
        </div>
        {joined && (
          <div className="flex items-center gap-2">
            <button
              onClick={toggleReadAloud}
              aria-pressed={readAloud}
              className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-room-raised"
            >
              <span className="sm:hidden">{readAloud ? "Sound on" : "Sound off"}</span>
              <span className="hidden sm:inline">{readAloud ? "Reading aloud: on" : "Reading aloud: off"}</span>
            </button>
            <button
              onClick={() => submit({ action: "end", sessionId: session.id })}
              disabled={submitting !== null || session.evaluations.length === 0}
              title={session.evaluations.length === 0 ? "Answer a question after your introduction first" : undefined}
              className="rounded-lg border border-room-line px-4 py-2 text-sm font-semibold hover:bg-room-raised disabled:opacity-40"
            >
              {submitting === "end" ? "Writing report…" : "End interview"}
            </button>
          </div>
        )}
      </header>

      {!joined ? (
        <Lobby
          session={session}
          voiceAvailable={voiceAvailable}
          onJoin={(chosenMode, chosenReadAloud) => {
            speakNext.current = chosenReadAloud;
            setMode(chosenMode);
            setReadAloud(chosenReadAloud);
            setJoined(true);
          }}
        />
      ) : (
        <main className="grid min-h-0 flex-1 lg:grid-cols-[1fr_24rem]">
          <div className="flex min-h-0 flex-col gap-8 overflow-y-auto px-5 py-8 sm:px-12 lg:py-10">
            <TopicProgress {...session} />
            <div className="max-w-3xl">
              <p className="mb-4 flex h-6 items-center gap-2.5 text-sm text-room-muted">
                <span className={`size-2.5 rounded-full bg-mint ${speaking ? "animate-breathe" : "opacity-40"}`} />
                {speaking ? "Interviewer is speaking" : roleName(session.position)}
              </p>
              <h1
                aria-live="polite"
                // Long questions are set smaller, so the answer stays on screen.
                className={`font-display leading-snug font-semibold ${question.content.length > LONG_QUESTION ? "text-xl sm:text-2xl" : "text-2xl sm:text-4xl sm:leading-tight"}`}
              >
                {question.content}
              </h1>
              {submitting === null && (
                <div className="mt-5 flex gap-2">
                  {/* Hidden once they have started speaking: repeating restarts the recording. */}
                  {readAloud && !speaking && !live && (
                    <QuietButton onClick={repeatQuestion}>Repeat question</QuietButton>
                  )}
                  <QuietButton
                    onClick={() => submit({ action: "skip", sessionId: session.id, questionId: question.id })}
                  >
                    Skip question
                  </QuietButton>
                </div>
              )}
            </div>

            <div className="mt-auto w-full max-w-3xl">
              {notice && (
                <p role="status" className="mb-4 rounded-lg bg-marker px-4 py-3 text-sm text-ink">
                  {notice}
                </p>
              )}
              {failed && (
                <div
                  role="alert"
                  className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-100 px-4 py-3 text-sm text-red-900"
                >
                  <p>
                    {failed.message}
                    {failed.request.action === "answer" && " Your answer is still here."}
                  </p>
                  <button
                    onClick={() => submit(failed.request)}
                    className="rounded-md bg-red-900 px-3 py-1.5 font-semibold text-white"
                  >
                    Try again
                  </button>
                </div>
              )}

              {mode === "text" ? (
                <>
                  <TextAnswer
                    value={draft}
                    onChange={setDraft}
                    submitting={submitting !== null}
                    onSubmit={() => answer(draft)}
                  />
                  {voiceAvailable && submitting === null && (
                    <button
                      onClick={() => {
                        setNotice(null);
                        setFailed(null);
                        setAsked({ questionId: question.id, endedAt: performance.now() });
                        setMode("voice");
                      }}
                      disabled={draft.trim().length > 0}
                      title={draft.trim() ? "Send or clear your typed answer first" : undefined}
                      className="mt-3 rounded-lg py-2 font-semibold text-mint disabled:opacity-40"
                    >
                      Answer by voice
                    </button>
                  )}
                </>
              ) : speaking ? (
                <button
                  onClick={() => speaker.stop()}
                  className="rounded-xl border border-room-line px-6 py-3.5 font-semibold hover:bg-room-raised"
                >
                  Skip to answering
                </button>
              ) : failed?.request.action === "answer" ? null : submitting === "end" || submitting === "skip" ? (
                <p role="status" className="text-room-muted">
                  {submitting === "end" ? "Writing your report…" : "Moving on…"}
                </p>
              ) : (
                <VoiceRecorder
                  key={question.id}
                  sessionId={session.id}
                  questionEndedAt={asked!.endedAt}
                  submitting={submitting !== null}
                  onLive={setLive}
                  onAnswer={({ text, speech }) => {
                    setLive({ final: text, interim: "" });
                    void answer(text, speech);
                  }}
                  onUseText={useText}
                />
              )}
            </div>
          </div>
          <div className="flex max-h-[32rem] min-h-0 flex-col border-t border-room-line bg-room-raised lg:max-h-none lg:border-t-0 lg:border-l">
            <TranscriptPanel messages={session.messages} live={live} />
          </div>
        </main>
      )}
    </div>
  );
}

function QuietButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="rounded-lg border border-room-line px-3.5 py-2 text-sm font-semibold text-room-muted transition-colors hover:bg-room-raised hover:text-room-text"
    >
      {children}
    </button>
  );
}
