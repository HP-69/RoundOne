import Link from "next/link";
import { Brand, DemoNotice, MissingKeyNotice } from "@/shared/ui/Brand";
import { SetupForm } from "@/features/interview/components/SetupForm";
import { interviewerConfigured, isDemoMode } from "@/server/config/env";
import { InterviewList } from "@/features/history/components/InterviewList";
import { log } from "@/server/observability/logger";
import {
  availableTransports,
  findSampleId,
  listSessions,
  type SessionSummary,
} from "@/features/interview/server/service";

import { visitorId } from "@/server/http/visitor";

const RECENT_LIMIT = 5;

export default function HomePage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8">
      <header className="py-6">
        <Brand />
      </header>
      {isDemoMode() && <DemoNotice className="mb-6" />}
      {!interviewerConfigured() && <MissingKeyNotice className="mb-6" />}

      <main className="grid gap-x-16 gap-y-12 pt-6 lg:grid-cols-[1fr_22rem] lg:pt-10">
        <div>
          <h1 className="max-w-2xl font-display text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl">
            Practise for the job you want.
          </h1>
          <p className="mt-5 mb-10 max-w-xl text-lg text-muted">
            Paste the posting and share your GitHub. Verdict works out what the job needs, talks it through with you
            live, and scores you with quotes from what you said.
          </p>
          <SetupForm transports={availableTransports()} demo={isDemoMode()} />
        </div>

        <aside className="space-y-10 lg:pt-3">
          <Example />
          <section aria-labelledby="recent">
            <h2 id="recent" className="mb-3 font-semibold">
              Recent interviews
            </h2>
            <Recent />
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
        <span className="marker">we store it under a unique constraint, so the second insert fails</span> and we return
        the first response.”
      </blockquote>
      <p className="mt-4 text-sm leading-relaxed text-room-text">
        <strong className="text-marker">Depth 4 of 5.</strong> You named the mechanism. Next time, say how long you keep
        the key.
      </p>
    </figure>
  );
}

async function Recent() {
  let sessions: SessionSummary[];
  let sampleId: string | null;
  try {
    [sessions, sampleId] = await Promise.all([listSessions(await visitorId(), RECENT_LIMIT), findSampleId()]);
  } catch (error) {
    log.error("home.recent_failed", { error });
    return (
      <p className="text-sm text-muted">
        Can&apos;t reach the database. Check that Postgres is running and DATABASE_URL is set in .env.
      </p>
    );
  }
  return (
    <>
      {sessions.length > 0 ? (
        <InterviewList sessions={sessions} />
      ) : (
        <p className="text-sm text-muted">Your interviews will be listed here.</p>
      )}
      <p className="mt-4 flex gap-5 text-sm font-semibold text-pine">
        {sessions.length > 0 && (
          <Link href="/history" className="hover:underline">
            See all
          </Link>
        )}
        {sampleId && (
          <Link href={`/report/${sampleId}`} className="hover:underline">
            See a sample report
          </Link>
        )}
      </p>
    </>
  );
}
