"use client";

import { useState } from "react";
import { DOMAINS, LEVELS, type SessionView } from "@/features/interview/schemas";

export type AnswerMode = "voice" | "text";

type Props = {
  session: SessionView;
  voiceAvailable: boolean;
  onJoin: (mode: AnswerMode, readAloud: boolean) => void;
};

/** Browsers only allow audio after a click, so the interview starts from here. */
export function Lobby({ session, voiceAvailable, onJoin }: Props) {
  const [mode, setMode] = useState<AnswerMode>(voiceAvailable ? "voice" : "text");
  const [readAloud, setReadAloud] = useState(true);
  const resuming = session.evaluations.length > 0;

  const optionClass =
    "flex gap-3 rounded-xl border border-room-line p-4 has-checked:border-mint has-checked:bg-room-raised has-disabled:opacity-60 has-focus-visible:outline-2 has-focus-visible:outline-mint";

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-12">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">{resuming ? "Pick up where you left off" : "Ready when you are"}</h1>
      <p className="mt-4 text-lg text-room-muted">
        {DOMAINS[session.domain].label}, {LEVELS[session.level].label}. {session.topics.length} topics, each with up to two follow-ups.
      </p>

      <fieldset className="mt-8 space-y-3">
        <legend className="mb-3 font-semibold">How will you answer?</legend>
        <label className={optionClass}>
          <input type="radio" name="mode" checked={mode === "voice"} disabled={!voiceAvailable} onChange={() => setMode("voice")} className="mt-1 size-4 shrink-0 accent-mint" />
          <span>
            <span className="block font-semibold">By voice</span>
            <span className="block text-sm text-room-muted">
              {voiceAvailable
                ? "Audio is sent to Deepgram for transcription. Measures pace, filler words and response time."
                : "Needs DEEPGRAM_API_KEY in .env."}
            </span>
          </span>
        </label>
        <label className={optionClass}>
          <input type="radio" name="mode" checked={mode === "text"} onChange={() => setMode("text")} className="mt-1 size-4 shrink-0 accent-mint" />
          <span>
            <span className="block font-semibold">By typing</span>
            <span className="block text-sm text-room-muted">No microphone needed.</span>
          </span>
        </label>
      </fieldset>

      <label className="mt-5 flex items-center gap-3">
        <input type="checkbox" checked={readAloud} onChange={(e) => setReadAloud(e.target.checked)} className="size-4 accent-mint" />
        Read questions aloud
      </label>

      <button onClick={() => onJoin(mode, readAloud)} className="mt-9 self-start rounded-xl bg-mint px-8 py-4 text-lg font-semibold text-room hover:opacity-90">
        {resuming ? "Resume interview" : "Begin"}
      </button>
    </main>
  );
}
