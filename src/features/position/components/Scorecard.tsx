import type { Requirement, RoleProfile } from "@/features/position/schemas";

/** What the interview will test and where each requirement came from. Used on the dark lobby screen. */
export function Scorecard({ profile }: { profile: RoleProfile }) {
  const groups = [
    { title: "Must have", items: profile.requirements.filter((r) => r.importance === "must") },
    { title: "Nice to have", items: profile.requirements.filter((r) => r.importance === "nice") },
  ].filter((group) => group.items.length > 0);

  return (
    <section aria-labelledby="scorecard" className="rounded-2xl border border-room-line bg-room-raised p-6 sm:p-8">
      <h2 id="scorecard" className="font-display text-2xl font-bold tracking-tight">
        What this job needs
      </h2>
      <p className="mt-2 leading-relaxed text-room-muted">{profile.summary}</p>
      {groups.map(({ title, items }) => (
        <div key={title} className="mt-6">
          <h3 className="text-sm font-semibold text-mint">{title}</h3>
          <ul className="mt-1 divide-y divide-room-line">
            {items.map((requirement) => (
              <RequirementRow key={requirement.skill} requirement={requirement} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function RequirementRow({ requirement: { skill, jobQuote, resumeQuote } }: { requirement: Requirement }) {
  return (
    <li className="py-3">
      <p className="font-semibold">{skill}</p>
      {jobQuote && <p className="mt-1 text-sm leading-relaxed text-room-muted">The posting: “{jobQuote}”</p>}
      {resumeQuote && (
        <p className="mt-1 text-sm leading-relaxed text-room-muted">
          Your resume: <span className="text-room-text">“{resumeQuote}”</span>
        </p>
      )}
    </li>
  );
}
