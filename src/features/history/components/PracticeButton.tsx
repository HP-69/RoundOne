"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { practiseAgain } from "@/features/interview/client";

export function PracticeButton({ sessionId, skills }: { sessionId: string; skills: string[] }) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      router.push(`/interview/${(await practiseAgain(sessionId)).id}`);
    } catch (e) {
      setError((e as Error).message);
      setStarting(false);
    }
  }

  return (
    <section className="flex flex-col items-start gap-5 rounded-2xl bg-pine-soft p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">
          {skills.length ? "Practise your weak spots" : "Go again"}
        </h2>
        <p className="mt-1.5 max-w-xl text-muted">
          {skills.length
            ? `Same job, new questions, starting with ${skills.slice(0, 3).join(", ")}.`
            : "Same job, new questions. Nothing was weak this time."}
        </p>
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-800">
            {error}
          </p>
        )}
      </div>
      <button
        onClick={start}
        disabled={starting}
        className="shrink-0 rounded-xl bg-pine px-6 py-3.5 font-semibold text-white hover:bg-pine-deep disabled:opacity-70"
      >
        {starting ? "Planning new questions…" : "Practise again"}
      </button>
    </section>
  );
}
