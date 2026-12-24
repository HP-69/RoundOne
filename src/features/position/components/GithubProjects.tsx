"use client";

import { useId, useState } from "react";
import type { GithubBrief } from "@/lib/githubBrief";
import { requestJson } from "@/shared/lib/http";

type Props = { value: string; onChange: (value: string) => void };

/** Shows exactly which public projects the interviewer will know about before the interview starts. */
export function GithubProjects({ value, onChange }: Props) {
  const id = useId();
  const [brief, setBrief] = useState<GithubBrief | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    setBrief(null);
    try {
      setBrief(await requestJson<GithubBrief>("/api/candidate/github", { profile: value }));
    } catch (e) {
      setError((e as Error).message);
    }
    setLoading(false);
  }

  return (
    <div>
      <label htmlFor={id} className="font-semibold">
        GitHub profile <span className="font-normal text-muted">(optional)</span>
      </label>
      <p id={`${id}-help`} className="mt-1 mb-2.5 text-sm text-muted">
        The interviewer reads your best public projects and asks about the choices you made in them.
      </p>
      <div className="flex gap-3">
        <input
          id={id}
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby={`${id}-help`}
          placeholder="github.com/username"
          maxLength={200}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setBrief(null);
            setError(null);
          }}
          onKeyDown={(e) => {
            // Enter here means "look me up", not "start the interview".
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (value.trim() && !loading) void load();
          }}
          className="block h-13 w-full min-w-0 rounded-xl border border-line bg-surface px-4 focus:border-pine"
        />
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading || !value.trim()}
          className="shrink-0 rounded-xl border border-pine px-4 font-semibold text-pine transition-colors hover:bg-pine-soft disabled:opacity-50 sm:px-5"
        >
          {loading ? "Fetching…" : "Fetch projects"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-800">
          {error}
        </p>
      )}
      <div role="status">{brief && <Preview brief={brief} />}</div>
    </div>
  );
}

function Preview({ brief }: { brief: GithubBrief }) {
  if (brief.repos.length === 0)
    return <p className="mt-3 text-sm text-muted">{brief.username} has no public projects to ask about.</p>;
  return (
    <section
      aria-label="Projects the interviewer will know about"
      className="mt-4 rounded-2xl border border-line bg-surface"
    >
      <h3 className="border-b border-line px-5 py-3 text-sm text-muted">
        You may be asked about these projects by <span className="font-semibold text-ink">{brief.username}</span>
      </h3>
      <ul className="divide-y divide-line">
        {brief.repos.map((repo) => (
          <li key={repo.name} className="px-5 py-4">
            <div className="flex items-baseline justify-between gap-3">
              <a
                href={repo.url}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 font-semibold break-words text-pine hover:underline"
              >
                {repo.name}
              </a>
              {repo.stars > 0 && (
                <span className="shrink-0 text-sm text-muted tabular-nums">
                  {repo.stars.toLocaleString("en")} {repo.stars === 1 ? "star" : "stars"}
                </span>
              )}
            </div>
            {repo.description && <p className="mt-0.5 text-sm leading-relaxed text-muted">{repo.description}</p>}
            <p className="mt-2 flex flex-wrap gap-1.5 text-sm">
              {repo.patterns.map((pattern) => (
                <span key={pattern} className="rounded-md bg-marker px-2 py-0.5">
                  {pattern}
                </span>
              ))}
              {repo.stack.slice(0, 4).map((tech) => (
                <span key={tech} className="rounded-md bg-pine-soft px-2 py-0.5">
                  {tech}
                </span>
              ))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
