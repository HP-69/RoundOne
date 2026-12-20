"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TrendPoint } from "@/features/history/domain";

const PINE = "#0c5a4b";
const GRID = "#d8e0dc";
const TICK = { fill: "#52625c", fontSize: 13 };

export function ScoreTrend({ points }: { points: TrendPoint[] }) {
  // Several interviews can share a day, so points are placed by order.
  const data = points.map((point, i) => ({ ...point, order: i }));
  return (
    <div
      className="h-56"
      role="img"
      aria-label={`Overall scores over time: ${points.map((p) => `${p.label} ${p.score}`).join(", ")}`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 16, bottom: 0, left: -24 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis
            dataKey="order"
            padding={{ left: 24, right: 24 }}
            tickFormatter={(i: number) => data[i]?.label ?? ""}
            tickLine={false}
            axisLine={{ stroke: GRID }}
            tick={TICK}
          />
          <YAxis domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} tickLine={false} axisLine={false} tick={TICK} />
          <Tooltip content={<PointTooltip />} cursor={{ stroke: GRID }} isAnimationActive={false} />
          <Line
            dataKey="score"
            stroke={PINE}
            strokeWidth={2}
            dot={{ r: 4, fill: PINE }}
            activeDot={{ r: 6 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function PointTooltip({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload?: TrendPoint }> }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-md">
      <p className="font-semibold">{point.score.toFixed(1)} out of 5</p>
      <p className="text-muted">{point.label}</p>
    </div>
  );
}
