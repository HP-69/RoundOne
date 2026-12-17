import Link from "next/link";
import { Brand, DemoNotice } from "@/shared/ui/Brand";
import { SetupForm } from "@/features/interview/components/SetupForm";
import { VerdictBadge } from "@/features/report/components/VerdictBadge";
import { isDemoMode } from "@/server/config/env";
import { listSessions, type SessionSummary } from "@/features/interview/server/service";
import { roleName, roundName } from "@/features/position/format";

import { visitorId } from "@/server/http/visitor";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const recent = await listSessions(await visitorId(), 5).catch((error) => {
    console.error("Could not load recent interviews:", error);
    return null;
  });

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8">
      <header className="py-6">
        <Brand />
      </header>
      {isDemoMode() && <DemoNotice className="mb-6" />}

      <main className="grid gap-x-16 gap-y-12 pt-6 lg:grid-cols-[1fr_22rem] lg:pt-10">
        <div>
          <h1 className="max-w-2xl font-display text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl">
            Practise for the job you want.
          </h1>
          <p className="mt-5 mb-10 max-w-xl text-lg text-muted">
            Paste the posting. Verdict works out what the job needs, interviews you on it out loud, and scores you with quotes from what you said.
          </p>
          <SetupForm />
        </div>

        <aside className="space-y-10 lg:pt-3">
          <Example />
          <section aria-labelledby="recent">
            <h2 id="recent" className="mb-3 font-semibold">Recent interviews</h2>
            <RecentList sessions={recent} />
          </section>
        </aside>
      </main>
    </div>
  );
}

function Example() {
  return (
    <figure className="rounded-2xl bg-pine-deep p-6 text-room-text">
      <figcaption className="text-sm text-room-muted">Example feedback</figcaption>
      <blockquote className="mt-3 text-lg leading-relaxed">
        “So the client sends a key, and{" "}
        <span className="marker">we store it under a unique constraint, so the second insert fails</span> and we return the
        first response.”
      </blockquote>
      <p className="mt-4 text-sm leading-relaxed text-room-text">
        <strong className="text-marker">Depth 4 of 5.</strong> You named the mechanism. Next time, say how long you keep the key.
      </p>
    </figure>
  );
}

function RecentList({ sessions }: { sessions: SessionSummary[] | null }) {
  if (!sessions) {
    return <p className="text-sm text-muted">Can&apos;t reach the database. Check that Postgres is running and DATABASE_URL is set in .env.</p>;
  }
  if (sessions.length === 0) {
    return <p className="text-sm text-muted">Your finished interviews will be listed here.</p>;
  }
  return (
    <ul className="divide-y divide-line border-y border-line">
      {sessions.map((s) => {
        const done = s.status === "COMPLETED";
        return (
          <li key={s.id}>
            <Link href={done ? `/report/${s.id}` : `/interview/${s.id}`} className="group flex items-center justify-between gap-3 py-3">
              <span className="min-w-0">
                <span className="block truncate font-medium group-hover:text-pine group-hover:underline">{roleName(s.position)}</span>
                <span className="block text-sm text-muted">
                  {roundName(s.position)}, {new Date(s.createdAt).toLocaleDateString("en", { month: "short", day: "numeric" })}
                </span>
              </span>
              {s.verdictBand ? <VerdictBadge band={s.verdictBand} /> : <span className="text-sm font-semibold text-pine">Resume</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
