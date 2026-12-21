import type { VerdictBand } from "@/features/interview/schemas";

const STYLES: Record<VerdictBand, { className: string; icon: string }> = {
  "Strong Hire": { className: "bg-emerald-800 text-white", icon: "M4 8.5 7 11.5 12.5 5" },
  Hire: { className: "bg-emerald-100 text-emerald-900", icon: "M4 8.5 7 11.5 12.5 5" },
  "Lean No Hire": { className: "bg-amber-100 text-amber-900", icon: "M4 8h8" },
  "No Hire": { className: "bg-red-100 text-red-900", icon: "M5 5l6 6M11 5l-6 6" },
};

export function VerdictBadge({ band, large = false }: { band: VerdictBand; large?: boolean }) {
  const { className, icon } = STYLES[band];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${className} ${large ? "px-4 py-1.5 text-lg" : "px-2.5 py-0.5 text-sm"}`}
    >
      <svg
        viewBox="0 0 16 16"
        className={large ? "size-5" : "size-4"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={icon} />
      </svg>
      {band}
    </span>
  );
}
