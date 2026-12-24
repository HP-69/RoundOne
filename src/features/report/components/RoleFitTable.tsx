import { depthLadder, expectedDepth } from "@/features/interview/domain/depth";
import type { Position } from "@/features/position/schemas";
import type { FitStatus, RoleFit } from "@/features/report/domain/roleFit";

const STATUS: Record<FitStatus, { label: string; className: string }> = {
  strong: { label: "Strong", className: "bg-emerald-100 text-emerald-900" },
  developing: { label: "Developing", className: "bg-amber-100 text-amber-900" },
  gap: { label: "Gap", className: "bg-red-100 text-red-900" },
  untested: { label: "Not tested", className: "bg-line text-muted" },
};

type Props = { fit: RoleFit; position: Pick<Position, "level" | "round"> };

export function RoleFitTable({ fit, position }: Props) {
  const ladder = depthLadder(position.round);
  const expected = ladder[expectedDepth(position.level)].label.toLowerCase();
  const { total, tested, strong } = fit.mustHaves;
  return (
    <section aria-labelledby="fit">
      <h2 id="fit" className="font-display text-3xl font-bold tracking-tight">
        How you measure up to the job
      </h2>
      <p className="mt-2 mb-6 text-muted">
        Strong on {strong} of {total} must-haves. {tested < total && `${total - tested} not reached in this interview.`}{" "}
        Depth is the hardest kind of question you answered well. At your level, aim for {expected}.
      </p>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {fit.requirements.map((r) => (
          <li
            key={r.skill}
            className="grid gap-x-6 gap-y-2 px-5 py-4 sm:grid-cols-[1fr_6rem_7rem_4rem] sm:items-center sm:px-7"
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
            <Depth reached={r.depth} label={r.depth ? ladder[r.depth].label : "None yet"} />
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

function Depth({ reached, label }: { reached: number | null; label: string }) {
  // Keeps the column in place when there is nothing to show.
  if (reached === null) return <span className="hidden sm:block" />;
  return (
    <span className="text-sm">
      <span className="flex gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span key={n} className={`h-1.5 w-6 rounded-full ${n <= reached ? "bg-pine" : "bg-line"}`} />
        ))}
      </span>
      <span className="mt-1 block">
        <span className="sr-only">Depth: </span>
        {label}
      </span>
    </span>
  );
}
