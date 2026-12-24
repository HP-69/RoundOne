import type { Metadata } from "next";
import { visitorId } from "@/server/http/visitor";
import { notFound, redirect } from "next/navigation";
import { Room } from "@/features/interview/components/Room";
import { availableTransports, getSession } from "@/features/interview/server/service";

export const metadata: Metadata = { title: "Interview" };

export default async function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession((await params).id, await visitorId());
  if (!session) notFound();
  if (session.status === "COMPLETED") redirect(`/report/${session.id}`);
  return <Room initialSession={session} transports={availableTransports()} />;
}
