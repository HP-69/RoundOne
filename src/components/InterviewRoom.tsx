"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Brand } from "@/components/Brand";
import { TextAnswer } from "@/components/TextAnswer";
import { TopicProgress } from "@/components/TopicProgress";
import { TranscriptPanel } from "@/components/TranscriptPanel";
import { fetchSession, RequestError, sendTurn } from "@/lib/api";
import { DOMAINS, LEVELS, type SessionView, type TurnRequest } from "@/lib/schemas";

export function InterviewRoom({ initialSession }: { initialSession: SessionView }) {
  const router = useRouter();
  const [session, setSession] = useState(initialSession);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState<TurnRequest["action"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const question = session.messages[session.messages.length - 1];

  async function submit(request: TurnRequest) {
    setSubmitting(request.action);
    setError(null);
    try {
      const next = await sendTurn(request).catch((e: unknown) => {
        // Someone (another tab, or a retry) already moved on: catch up instead of failing.
        if (e instanceof RequestError && e.status === 409) return fetchSession(session.id);
        throw e;
      });
      setDraft("");
      if (next.status === "COMPLETED") {
        router.push(`/report/${next.id}`);
        return;
      }
      setSession(next);
      setSubmitting(null);
    } catch (e) {
      setError((e as Error).message);
      setSubmitting(null);
    }
  }

  return (
    <div className="room flex min-h-dvh flex-col bg-room text-room-text lg:h-dvh">
      <header className="flex items-center justify-between gap-4 border-b border-room-line px-5 py-4 sm:px-8">
        <Brand />
        <p className="hidden text-sm text-room-muted sm:block">
          {DOMAINS[session.domain].label}, {LEVELS[session.level].label}
        </p>
        <button
          onClick={() => submit({ action: "end", sessionId: session.id })}
          disabled={submitting !== null || session.evaluations.length === 0}
          title={session.evaluations.length === 0 ? "Answer one question first" : undefined}
          className="rounded-lg border border-room-line px-4 py-2 text-sm font-semibold hover:bg-room-raised disabled:opacity-40"
        >
          {submitting === "end" ? "Writing your report…" : "End and get report"}
        </button>
      </header>

      <main className="grid min-h-0 flex-1 lg:grid-cols-[1fr_24rem]">
        <div className="flex min-h-0 flex-col gap-10 overflow-y-auto px-5 py-8 sm:px-12 lg:py-10">
          <TopicProgress {...session} />
          <h1 className="max-w-3xl font-display text-2xl leading-snug font-semibold sm:text-4xl sm:leading-tight">{question.content}</h1>
          <div className="mt-auto max-w-3xl">
            {error && <p role="alert" className="mb-4 rounded-lg bg-red-100 px-4 py-3 text-sm text-red-900">{error}</p>}
            <TextAnswer
              value={draft}
              onChange={setDraft}
              submitting={submitting !== null}
              onSubmit={() => submit({ action: "answer", sessionId: session.id, questionId: question.id, answer: draft })}
            />
          </div>
        </div>
        <div className="flex max-h-[32rem] min-h-0 flex-col border-t border-room-line bg-room-raised lg:max-h-none lg:border-t-0 lg:border-l">
          <TranscriptPanel messages={session.messages} />
        </div>
      </main>
    </div>
  );
}
