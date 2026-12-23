"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { LiveTranscript } from "@/features/interview/components/TranscriptPanel";
import { LiveTranscriber, type SpokenAnswer } from "@/features/voice/liveTranscriber";

type Props = {
  sessionId: string;
  /** performance.now() when the interviewer stopped speaking. */
  questionEndedAt: number;
  submitting: boolean;
  onLive: (live: LiveTranscript) => void;
  onAnswer: (answer: SpokenAnswer) => void;
  /** Switch to typing, carrying over whatever was heard. */
  onUseText: (heard: string, reason?: string) => void;
};

const BARS = 48;

/** Records one answer. Mount it when the candidate may speak; give it a new key for each question. */
export function VoiceRecorder({ sessionId, questionEndedAt, submitting, onLive, onAnswer, onUseText }: Props) {
  const [status, setStatus] = useState<"connecting" | "listening" | "finishing">("connecting");
  const [heard, setHeard] = useState("");
  const [nothingHeard, setNothingHeard] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const transcriber = useRef<LiveTranscriber>(null);
  const meter = useRef<HTMLDivElement>(null);

  const publish = useEffectEvent(onLive);
  const fallBack = useEffectEvent(onUseText);

  useEffect(() => {
    const levels: number[] = Array(BARS).fill(0);
    const current = new LiveTranscriber(sessionId, questionEndedAt, {
      onReady: () => setStatus("listening"),
      onTranscript: ({ locked, segment, interim }) => {
        const unlocked = [segment, interim].filter(Boolean).join(" ");
        setHeard([locked, unlocked].filter(Boolean).join(" "));
        publish({ final: locked, interim: unlocked });
      },
      // Straight to the DOM: this runs ten times a second.
      onLevel: (level) => {
        levels.push(Math.min(1, level * 6));
        levels.shift();
        levels.forEach((value, i) => {
          const bar = meter.current?.children[i] as HTMLElement | undefined;
          if (bar) bar.style.transform = `scaleY(${Math.max(0.06, value)})`;
        });
      },
      onFailure: (message, text) => fallBack(text, message),
    });
    transcriber.current = current;
    void current.start();
    return () => current.cancel();
  }, [sessionId, questionEndedAt, attempt]);

  async function finish() {
    setStatus("finishing");
    const answer = await transcriber.current!.finish();
    if (answer.text) return onAnswer(answer);
    setNothingHeard(true);
    setStatus("connecting");
    setAttempt((n) => n + 1);
  }

  const busy = submitting || status === "finishing";
  const label = submitting
    ? "Reviewing your answer…"
    : {
        connecting: "Connecting your microphone…",
        listening: "Listening. Take your time.",
        finishing: "Catching your last words…",
      }[status];

  return (
    <div>
      <div className="flex items-center gap-5 rounded-2xl border border-room-line bg-room-raised px-5 py-4">
        <div
          ref={meter}
          aria-hidden="true"
          className={`flex h-14 flex-1 items-center gap-1 transition-opacity ${busy ? "opacity-30" : ""}`}
        >
          {Array.from({ length: BARS }, (_, i) => (
            <span
              key={i}
              className="h-full flex-1 rounded-full bg-mint transition-transform duration-100"
              style={{ transform: "scaleY(0.06)" }}
            />
          ))}
        </div>
      </div>
      <p role="status" className="mt-3 text-room-muted">
        {nothingHeard && status !== "finishing" && !heard ? "We didn't hear anything that time. Try again." : label}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          onClick={finish}
          disabled={busy || status !== "listening"}
          className="rounded-xl bg-mint px-7 py-3.5 font-semibold text-room transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          I&apos;m done answering
        </button>
        <button
          onClick={() => onUseText(heard)}
          disabled={busy}
          className="rounded-xl px-4 py-3.5 font-semibold text-room-text hover:bg-room-raised disabled:opacity-40"
        >
          Type instead
        </button>
      </div>
    </div>
  );
}
