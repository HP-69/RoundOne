import Link from "next/link";
import { formatDay } from "@/features/history/domain";
import type { SessionSummary } from "@/features/interview/server/service";
import { roleName, roundName } from "@/features/position/format";
import { VerdictBadge } from "@/features/report/components/VerdictBadge";

type Props = { sessions: SessionSummary[]; action?: (session: SessionSummary) => React.ReactNode };

export function InterviewList({ sessions, action }: Props) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {sessions.map((s) => (
        <li key={s.id} className="flex items-center gap-3">
          <Link
            href={s.status === "COMPLETED" ? `/report/${s.id}` : `/interview/${s.id}`}
            className="group flex min-w-0 flex-1 items-center justify-between gap-3 py-3.5"
          >
            <span className="min-w-0">
              <span className="block truncate font-medium group-hover:text-pine group-hover:underline">
                {roleName(s.position)}
              </span>
              <span className="block text-sm text-muted">
                {roundName(s.position)}, {formatDay(s.createdAt)}
              </span>
            </span>
            {s.verdictBand ? (
              <VerdictBadge band={s.verdictBand} />
            ) : (
              <span className="text-sm font-semibold text-pine">Resume</span>
            )}
          </Link>
          {action?.(s)}
        </li>
      ))}
    </ul>
  );
}
