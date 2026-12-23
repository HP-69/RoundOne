import { expect, it } from "vitest";
import { trendForMainRole } from "@/features/history/domain";
import type { SessionSummary } from "@/features/interview/server/service";

const session = (title: string, day: number, overallScore: number | null): SessionSummary => ({
  id: `${title}-${day}`,
  createdAt: `2026-12-0${day}T00:00:00.000Z`,
  status: "COMPLETED",
  overallScore,
  verdictBand: null,
  position: { title, company: null, level: "mid", round: "technical" },
});

it("follows the most practised role in date order and ignores unfinished interviews", () => {
  const trend = trendForMainRole([
    session("QA", 5, 4),
    session("Data", 3, 3),
    session("data ", 1, 2),
    session("Data", 4, null),
  ]);
  expect(trend?.points.map((p) => p.score)).toEqual([2, 3]);
});

it("needs two finished interviews", () =>
  expect(trendForMainRole([session("QA", 1, 4), session("Data", 2, 3)])).toBeNull());
