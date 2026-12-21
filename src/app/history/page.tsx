import type { Metadata } from "next";
import Link from "next/link";
import { DeleteButton } from "@/features/history/components/DeleteButton";
import { InterviewList } from "@/features/history/components/InterviewList";
import { ScoreTrend } from "@/features/history/components/ScoreTrend";
import { trendForMainRole } from "@/features/history/domain";
import { listSessions } from "@/features/interview/server/service";
import { roleName } from "@/features/position/format";
import { visitorId } from "@/server/http/visitor";
import { Brand } from "@/shared/ui/Brand";

export const metadata: Metadata = { title: "Your interviews" };

const HISTORY_LIMIT = 100;

export default async function HistoryPage() {
  const sessions = await listSessions(await visitorId(), HISTORY_LIMIT);
  const trend = trendForMainRole(sessions);

  return (
    <div className="mx-auto w-full max-w-4xl px-5 pb-20 sm:px-8">
      <header className="flex items-center justify-between py-6">
        <Brand />
        <Link href="/" className="rounded-xl bg-pine px-5 py-2.5 font-semibold text-white hover:bg-pine-deep">
          New interview
        </Link>
      </header>
      <main className="space-y-10 pt-4">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Your interviews</h1>
          <p className="mt-3 text-muted">Kept for this browser only. Clearing cookies loses access to them.</p>
        </div>
        {trend && (
          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <h2 className="mb-4 font-semibold">{trend.role}: overall score</h2>
            <ScoreTrend points={trend.points} />
          </section>
        )}
        {sessions.length ? (
          <InterviewList
            sessions={sessions}
            action={(s) => <DeleteButton sessionId={s.id} name={roleName(s.position)} />}
          />
        ) : (
          <p className="text-muted">You haven&apos;t done an interview yet.</p>
        )}
      </main>
    </div>
  );
}
