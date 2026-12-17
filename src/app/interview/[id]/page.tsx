import type { Metadata } from "next";
import { visitorId } from "@/server/http/visitor";
import { notFound, redirect } from "next/navigation";
import { InterviewRoom } from "@/features/interview/components/InterviewRoom";
import { voiceEnabled } from "@/server/config/env";
import { getSession } from "@/features/interview/server/service";

export const metadata: Metadata = { title: "Interview" };

export default async function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession((await params).id, await visitorId());
  if (!session) notFound();
  if (session.status === "COMPLETED") redirect(`/report/${session.id}`);
  return <InterviewRoom initialSession={session} voiceAvailable={voiceEnabled()} />;
}
