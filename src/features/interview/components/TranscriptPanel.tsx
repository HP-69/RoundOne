"use client";

import { useEffect, useRef } from "react";
import type { MessageView } from "@/features/interview/schemas";

export type LiveTranscript = { final: string; interim: string };

export const formatLatency = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export function TranscriptPanel({ messages, live }: { messages: MessageView[]; live?: LiveTranscript | null }) {
  const scroller = useRef<HTMLDivElement>(null);
  const hasLive = Boolean(live && (live.final || live.interim));

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, live?.final, live?.interim]);

  return (
    <section aria-label="Transcript" className="flex min-h-0 flex-1 flex-col">
      <h2 className="border-b border-room-line px-5 py-4 font-semibold">Transcript</h2>
      <div
        ref={scroller}
        tabIndex={0}
        role="log"
        aria-label="Conversation"
        className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5"
      >
        {messages.map((m) => (
          <Line key={m.id} role={m.role} latencyMs={m.responseLatencyMs}>
            {m.skipped ? <span className="text-room-muted italic">Skipped</span> : m.content}
          </Line>
        ))}
        {hasLive && (
          // Interim text changes several times a second; screen readers get the saved message instead.
          <div aria-hidden="true">
            <Line role="CANDIDATE" latencyMs={null}>
              {live!.final} <span className="text-room-muted italic">{live!.interim}</span>
            </Line>
          </div>
        )}
      </div>
    </section>
  );
}

function Line({
  role,
  latencyMs,
  children,
}: {
  role: MessageView["role"];
  latencyMs: number | null;
  children: React.ReactNode;
}) {
  const ai = role === "AI";
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-2 text-sm">
        <span className={`rounded-md px-2 py-0.5 font-semibold ${ai ? "bg-room-line text-mint" : "bg-mint text-room"}`}>
          {ai ? "Interviewer" : "You"}
        </span>
        {latencyMs !== null && <span className="text-room-muted">started after {formatLatency(latencyMs)}</span>}
      </p>
      <p className="leading-relaxed break-words">{children}</p>
    </div>
  );
}
