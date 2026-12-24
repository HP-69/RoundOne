"use client";

import { useState } from "react";
import { InterviewRoom } from "@/features/interview/components/InterviewRoom";
import { LiveRoom } from "@/features/interview/components/LiveRoom";
import type { SessionView, TransportMode } from "@/features/interview/schemas";

type Props = { initialSession: SessionView; transports: Record<TransportMode, boolean> };

/** Picks the room for how this interview is held, and moves to the other one if the live call can't go on. */
export function Room({ initialSession, transports }: Props) {
  const [session, setSession] = useState(initialSession);
  if (session.transportMode === "realtime") {
    return <LiveRoom initialSession={session} transports={transports} onFallback={setSession} />;
  }
  return (
    <InterviewRoom
      initialSession={session}
      voiceAvailable={transports.deepgram_stt}
      fellBack={initialSession.transportMode === "realtime"}
    />
  );
}
