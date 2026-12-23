import type { SessionSummary } from "@/features/interview/server/service";

export type TrendPoint = { id: string; date: string; label: string; score: number };

/** Finished interviews, oldest first, for the job practised most often. Null until there are two to compare. */
export function trendForMainRole(sessions: SessionSummary[]): { role: string; points: TrendPoint[] } | null {
  const byRole = new Map<string, SessionSummary[]>();
  for (const session of sessions) {
    if (session.overallScore === null) continue;
    const role = session.position.title.trim().toLowerCase();
    byRole.set(role, [...(byRole.get(role) ?? []), session]);
  }
  const main = [...byRole.values()].sort((a, b) => b.length - a.length)[0];
  if (!main || main.length < 2) return null;
  const points = main
    .map((s) => ({ id: s.id, date: s.createdAt, label: formatDay(s.createdAt), score: s.overallScore! }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { role: main[0].position.title, points };
}

export const formatDay = (iso: string) => new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric" });
