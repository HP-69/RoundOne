import type { Metadata } from "next";
import Link from "next/link";
import { visitorId } from "@/server/http/visitor";
import { notFound, redirect } from "next/navigation";
import { CompetencyRadar, TurnBars } from "@/features/report/components/AnalyticsCharts";
import { RoleFitTable } from "@/features/report/components/RoleFitTable";
import { assessRoleFit, skillsToPractise } from "@/features/report/domain/roleFit";
import { PracticeButton } from "@/features/history/components/PracticeButton";
import { Brand } from "@/shared/ui/Brand";
import { projectCoverage } from "@/features/report/domain/projects";
import { ProjectCoverage } from "@/features/report/components/ProjectCoverage";
import { pairTurns } from "@/features/report/domain/turns";
import { TurnBreakdown } from "@/features/report/components/TurnBreakdown";
import { VerdictBadge } from "@/features/report/components/VerdictBadge";
import { getSession } from "@/features/interview/server/service";
import { SCRIPTED_EVALUATOR } from "@/features/interview/schemas";
import { roleName, roundName } from "@/features/position/format";
import { competencyAverages, countedEvaluations, turnAverage } from "@/features/interview/domain/scoring";

export const metadata: Metadata = { title: "Report" };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession((await params).id, await visitorId());
  if (!session) notFound();
  if (!session.report) redirect(`/interview/${session.id}`);

  const { report } = session;
  const fit = assessRoleFit(session.roleProfile, session.evaluations, session.position.level);
  const turns = pairTurns(session);
  const topicsCovered = new Set(session.evaluations.map((e) => e.topic)).size;
  const spoken = turns.some((t) => t.answer.durationMs !== null);

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8">
      <header className="flex items-center justify-between py-6">
        <Brand />
        <div className="flex items-center gap-2 sm:gap-4">
          <a
            href={`/api/interview/${session.id}/export`}
            download
            className="rounded-xl px-3 py-2.5 font-semibold text-pine hover:underline"
          >
            Download
          </a>
          <Link href="/" className="rounded-xl bg-pine px-5 py-2.5 font-semibold text-white hover:bg-pine-deep">
            New interview
          </Link>
        </div>
      </header>

      {session.evaluator === SCRIPTED_EVALUATOR && (
        <p className="mb-6 rounded-lg bg-marker px-4 py-2.5 text-sm">
          <strong>{session.isSample ? "Sample report." : "Demo report."}</strong> These scores come from keyword
          matching, not an AI model.
        </p>
      )}

      <main className="space-y-14">
        <section className="grid gap-8 rounded-3xl bg-pine-deep p-6 text-room-text sm:p-10 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-5xl">{roleName(session.position)}</h1>
            <p className="mt-3 text-room-muted">
              {roundName(session.position)},{" "}
              {new Date(session.createdAt).toLocaleDateString("en", { dateStyle: "long" })}. {turns.length}{" "}
              {turns.length === 1 ? "answer" : "answers"} across {topicsCovered} of {session.topics.length} topics.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
            <p className="font-display text-6xl leading-none font-bold whitespace-nowrap tabular-nums sm:text-7xl">
              {report.overallScore.toFixed(1)}
              <span className="text-2xl font-medium text-room-muted"> / 5</span>
            </p>
            <VerdictBadge band={report.verdictBand} large />
          </div>
        </section>

        {report.summary && (
          <section aria-labelledby="summary" className="max-w-3xl">
            <h2 id="summary" className="font-display text-3xl font-bold tracking-tight">
              How deep your knowledge goes
            </h2>
            <p className="mt-4 text-lg leading-relaxed">{report.summary}</p>
          </section>
        )}

        <section aria-labelledby="speech">
          <h2 id="speech" className="sr-only">
            Speech
          </h2>
          <dl className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3">
            <Metric label="Speaking pace" value={report.avgWpm} unit="words per minute" />
            <Metric label="Filler words" value={report.totalFillerWords} unit="in total" />
            <Metric
              label="Time to start answering"
              value={report.avgResponseLatencyMs === null ? null : (report.avgResponseLatencyMs / 1000).toFixed(1)}
              unit="seconds on average"
            />
          </dl>
          {!spoken && (
            <p className="mt-3 text-sm text-muted">Pace and response time are only measured for spoken answers.</p>
          )}
        </section>

        <RoleFitTable fit={fit} position={session.position} />

        {session.repos.length > 0 && <ProjectCoverage projects={projectCoverage(session)} />}

        {!session.isSample && <PracticeButton sessionId={session.id} skills={skillsToPractise(fit)} />}

        <section className="grid gap-5 lg:grid-cols-2">
          <ChartCard title="Average by competency">
            <CompetencyRadar
              round={session.position.round}
              averages={competencyAverages(countedEvaluations(session.evaluations, session.position.level))}
            />
          </ChartCard>
          <ChartCard title="Average by answer">
            <TurnBars
              turns={turns.map((t, i) => ({
                name: `Q${i + 1}`,
                topic: t.evaluation.topic,
                average: turnAverage(t.evaluation),
              }))}
            />
          </ChartCard>
        </section>

        <section className="grid gap-x-10 gap-y-8 lg:grid-cols-3">
          <Bullets title="What worked" items={report.strengths} />
          <Bullets title="What held you back" items={report.weakAreas} />
          <Bullets title="What to do next" items={report.nextSteps} />
        </section>

        <section aria-labelledby="answers">
          <h2 id="answers" className="font-display text-3xl font-bold tracking-tight">
            Answer by answer
          </h2>
          <p className="mt-2 mb-6 text-muted">
            <span className="marker">Highlighted text</span> is the passage the depth score rests on.
          </p>
          <TurnBreakdown turns={turns} round={session.position.round} level={session.position.level} />
          <p className="mt-6 text-sm text-muted">
            Scored by {[...new Set(session.evaluations.map((e) => e.evaluatedBy))].join(" and ")}. This is one practice
            interview and scores can be wrong, so use them as a guide, not a judgement of you.
          </p>
        </section>
      </main>
    </div>
  );
}

function Metric({ label, value, unit }: { label: string; value: string | number | null; unit: string }) {
  return (
    <div className="bg-surface p-5 sm:p-6">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1">
        {value === null ? (
          <span className="font-display text-xl font-semibold text-muted">Not measured</span>
        ) : (
          <>
            <span className="font-display text-3xl font-bold tabular-nums">{value}</span>{" "}
            <span className="text-sm text-muted">{unit}</span>
          </>
        )}
      </dd>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="mb-4 font-semibold">{title}</h2>
      {children}
    </div>
  );
}

function Bullets({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h2 className="mb-4 border-b-2 border-ink pb-3 font-display text-xl font-bold">{title}</h2>
      <ul className="space-y-3 leading-relaxed">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
