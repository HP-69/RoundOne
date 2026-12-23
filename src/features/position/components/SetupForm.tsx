"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { startInterview } from "@/features/interview/client";
import { DOMAINS, LEVELS, MAX_CONTEXT_CHARS, type Domain, type Level } from "@/features/interview/schemas";

const optionClass =
  "relative rounded-xl border border-line bg-surface p-4 transition-colors hover:border-pine has-checked:border-pine has-checked:bg-pine-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-pine";

export function SetupForm() {
  const router = useRouter();
  const [domain, setDomain] = useState<Domain>("backend");
  const [level, setLevel] = useState<Level>("mid");
  const [resumeContext, setResumeContext] = useState("");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStarting(true);
    setError(null);
    try {
      const session = await startInterview({ domain, level, resumeContext: resumeContext.trim() || undefined });
      router.push(`/interview/${session.id}`);
    } catch (e) {
      setError((e as Error).message);
      setStarting(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-8">
      <fieldset>
        <legend className="mb-3 font-semibold">What are you interviewing for?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(DOMAINS) as Domain[]).map((key) => (
            <label key={key} className={`${optionClass} last:odd:sm:col-span-2`}>
              <input type="radio" name="domain" value={key} checked={domain === key} onChange={() => setDomain(key)} className="sr-only" />
              <span className="block font-semibold">{DOMAINS[key].label}</span>
              <span className="mt-0.5 block text-sm text-muted">{DOMAINS[key].blurb}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-3 font-semibold">At what level?</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(Object.keys(LEVELS) as Level[]).map((key) => (
            <label key={key} className={`${optionClass} px-4 py-3`}>
              <input type="radio" name="level" value={key} checked={level === key} onChange={() => setLevel(key)} className="sr-only" />
              <span className="block font-semibold">{LEVELS[key].label}</span>
              <span className="block text-sm text-muted">{LEVELS[key].blurb}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="context" className="font-semibold">
          Job description or resume <span className="font-normal text-muted">(optional)</span>
        </label>
        <p id="context-help" className="mt-1 mb-3 text-sm text-muted">Paste text here to aim some of the questions at that role or at your past work.</p>
        <textarea
          id="context"
          aria-describedby="context-help"
          value={resumeContext}
          onChange={(e) => setResumeContext(e.target.value)}
          maxLength={MAX_CONTEXT_CHARS}
          rows={4}
          className="block w-full resize-y rounded-xl border border-line bg-surface p-4 focus:border-pine"
        />
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <button
        type="submit"
        disabled={starting}
        className="w-full rounded-xl bg-pine px-6 py-4 text-lg font-semibold text-white transition-colors hover:bg-pine-deep disabled:opacity-70 sm:w-auto"
      >
        {starting ? "Preparing your questions…" : "Start interview"}
      </button>
    </form>
  );
}
