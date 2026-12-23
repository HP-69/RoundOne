"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteInterview } from "@/features/interview/client";

/** Asks once, in place, because deleting cannot be undone. */
export function DeleteButton({ sessionId, name }: { sessionId: string; name: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "confirm" | "deleting" | "failed">("idle");

  async function remove() {
    setStep("deleting");
    try {
      await deleteInterview(sessionId);
      router.refresh();
    } catch {
      setStep("failed");
    }
  }

  if (step === "idle") {
    return (
      <button
        onClick={() => setStep("confirm")}
        aria-label={`Delete ${name}`}
        className="rounded-lg px-3 py-2 text-sm font-semibold text-muted hover:text-red-800"
      >
        Delete
      </button>
    );
  }
  return (
    <span className="flex items-center gap-1 text-sm">
      <button
        onClick={remove}
        disabled={step === "deleting"}
        className="rounded-lg bg-red-800 px-3 py-2 font-semibold text-white disabled:opacity-60"
      >
        {step === "failed" ? "Couldn't delete. Retry" : step === "deleting" ? "Deleting…" : "Delete for good"}
      </button>
      <button
        onClick={() => setStep("idle")}
        disabled={step === "deleting"}
        className="rounded-lg px-3 py-2 font-semibold text-muted"
      >
        Keep
      </button>
    </span>
  );
}
