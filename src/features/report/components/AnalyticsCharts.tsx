"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Round } from "@/features/position/catalog";
import { competenciesFor, type CompetencyKey } from "@/features/interview/domain/scoring";

const PINE = "#0c5a4b";
const GRID = "#d8e0dc";
const MUTED = "#52625c";

export function CompetencyRadar({ averages, round }: { averages: Record<CompetencyKey, number>; round: Round }) {
  const data = competenciesFor(round).map(({ key, label }) => ({ label, score: averages[key] }));
  return (
    <div
      className="h-72 [&_svg]:overflow-visible"
      role="img"
      aria-label={`Average scores out of 5. ${data.map((d) => `${d.label} ${d.score}`).join(", ")}`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="68%" accessibilityLayer={false}>
          <PolarGrid stroke={GRID} />
          <PolarRadiusAxis domain={[0, 5]} tickCount={6} tick={false} axisLine={false} />
          <PolarAngleAxis
            dataKey="label"
            tick={(props) => (
              <CompetencyTick {...props} score={data[props.index].score} nudge={[-12, 0, 8, 0][props.index]} />
            )}
          />
          <Radar
            dataKey="score"
            stroke={PINE}
            strokeWidth={2}
            fill={PINE}
            fillOpacity={0.18}
            dot={{ r: 4, fill: PINE, fillOpacity: 1 }}
            isAnimationActive={false}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Name over value, so the side labels stay narrow enough for phones. */
function CompetencyTick({
  x,
  y,
  textAnchor,
  payload,
  score,
  nudge,
}: {
  x: string | number;
  y: string | number;
  textAnchor?: "start" | "middle" | "end" | "inherit";
  payload: { value: string };
  score: number;
  /** Keeps the top and bottom labels clear of the grid. */
  nudge: number;
}) {
  return (
    <text x={x} y={Number(y) + nudge} textAnchor={textAnchor} fill="#12211d" fontSize={13}>
      <tspan x={x} dy="-0.2em">
        {payload.value}
      </tspan>
      <tspan x={x} dy="1.2em" fontWeight={700}>
        {score.toFixed(1)}
      </tspan>
    </text>
  );
}

export type TurnBar = { name: string; topic: string; average: number };

export function TurnBars({ turns }: { turns: TurnBar[] }) {
  return (
    <div
      className="h-72"
      role="img"
      aria-label={`Average score per answer. ${turns.map((t) => `${t.name}, ${t.topic}: ${t.average}`).join(". ")}`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={turns} margin={{ top: 20, right: 8, bottom: 0, left: -24 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: GRID }} tick={{ fill: MUTED, fontSize: 13 }} />
          <YAxis
            domain={[0, 5]}
            ticks={[0, 1, 2, 3, 4, 5]}
            tickLine={false}
            axisLine={false}
            tick={{ fill: MUTED, fontSize: 13 }}
          />
          <Tooltip cursor={{ fill: GRID, fillOpacity: 0.45 }} content={<TurnTooltip />} isAnimationActive={false} />
          <Bar dataKey="average" fill={PINE} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false}>
            {turns.length <= 8 && (
              <LabelList dataKey="average" position="top" fill="#12211d" fontSize={13} fontWeight={600} />
            )}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function TurnTooltip({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload?: TurnBar }> }) {
  const turn = payload?.[0]?.payload;
  if (!active || !turn) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-md">
      <p className="font-semibold">{turn.average} out of 5</p>
      <p className="text-muted">
        {turn.name}: {turn.topic}
      </p>
    </div>
  );
}
