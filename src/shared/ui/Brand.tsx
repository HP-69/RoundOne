import Link from "next/link";

export function Brand({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      className={`inline-flex items-center gap-2 rounded font-display text-xl font-bold tracking-tight ${className}`}
    >
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
        <rect width="24" height="24" rx="6" className="fill-pine" />
        <path
          d="M6 9v6M10 6.5v11M14 9.5v5M18 11v2"
          stroke="var(--color-marker)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      Verdict
    </Link>
  );
}

/** Said before the form is filled in, because every interview needs a model to run it. */
export function MissingKeyNotice({ className = "" }: { className?: string }) {
  return (
    <p role="status" className={`rounded-lg bg-marker px-4 py-2.5 text-sm text-ink ${className}`}>
      <strong>No AI key yet.</strong> Interviews can&apos;t start until GEMINI_API_KEY or GROQ_API_KEY is set in .env.
      To look around without any keys, set LLM_PROVIDERS=&quot;scripted&quot;. Restart the server after either change.
    </p>
  );
}

export function DemoNotice({ className = "" }: { className?: string }) {
  return (
    <p className={`rounded-lg bg-marker px-4 py-2.5 text-sm text-ink ${className}`}>
      <strong>Demo mode.</strong> Questions are fixed and scores come from keyword matching, not an AI model. Set
      GEMINI_API_KEY or GROQ_API_KEY and remove LLM_PROVIDERS=&quot;scripted&quot; for real evaluations.
    </p>
  );
}
