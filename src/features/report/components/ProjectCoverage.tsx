type Project = { name: string; url: string; discussed: boolean };

/** Which of the candidate's public projects came up in the interview. */
export function ProjectCoverage({ projects }: { projects: Project[] }) {
  const discussed = projects.filter((p) => p.discussed).length;
  return (
    <section aria-labelledby="projects">
      <h2 id="projects" className="font-semibold">
        GitHub project coverage
      </h2>
      <p className="mt-1 text-sm text-muted">
        {discussed} of {projects.length} projects came up. Be ready to talk about the rest.
      </p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {projects.map(({ name, url, discussed }) => (
          <li key={name}>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className={`inline-block rounded-full border px-3 py-1 text-sm font-semibold hover:underline ${discussed ? "border-pine bg-pine-soft text-pine" : "border-line text-muted"}`}
            >
              {name}
              <span className="font-normal">{discussed ? " · discussed" : " · not discussed"}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
