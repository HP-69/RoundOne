import type { FitStatus, RoleFit } from "@/features/report/domain/roleFit";

const STATUS: Record<FitStatus, { label: string; className: string }> = {
  strong: { label: "Strong", className: "bg-emerald-100 text-emerald-900" },
  developing: { label: "Developing", className: "bg-amber-100 text-amber-900" },
  gap: { label: "Gap", className: "bg-red-100 text-red-900" },
  untested: { label: "Not tested", className: "bg-line text-muted" },
};

export function RoleFitTable({ fit }: { fit: RoleFit }) {
  const { total, tested, strong } = fit.mustHaves;
  return (
    <section aria-labelledby="fit">
      <h2 id="fit" className="font-display text-3xl font-bold tracking-tight">
        How you measure up to the job
      </h2>
      <p className="mt-2 mb-6 text-muted">
        Strong on {strong} of {total} must-haves. {tested < total && `${total - tested} not reached in this interview.`}
      </p>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {fit.requirements.map((r) => (
          <li
            key={r.skill}
            className="grid gap-x-6 gap-y-2 px-5 py-4 sm:grid-cols-[1fr_auto_4rem] sm:items-center sm:px-7"
          >
            <div>
              <p className="font-semibold">
                {r.skill}{" "}
                <span className="ml-1 text-sm font-normal text-muted">
                  {r.importance === "must" ? "Must have" : "Nice to have"}
                </span>
              </p>
              {r.jobQuote && <p className="mt-0.5 text-sm leading-relaxed text-muted">“{r.jobQuote}”</p>}
            </div>
            <span
              className={`justify-self-start rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${STATUS[r.status].className}`}
            >
              {STATUS[r.status].label}
            </span>
            <span className="font-semibold tabular-nums sm:text-right">
              {r.score === null ? "" : `${r.score.toFixed(1)} / 5`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
