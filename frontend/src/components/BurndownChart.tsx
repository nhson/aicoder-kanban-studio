"use client";

import { useEffect, useState } from "react";
import { getSprintBurndown, type BurndownData } from "@/lib/api";

interface Props {
  sprintId: number;
  sprintName: string;
}

const W = 320;
const H = 140;
const PAD = { top: 10, right: 12, bottom: 28, left: 32 };

function toPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  return points
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
}

export const BurndownChart = ({ sprintId, sprintName }: Props) => {
  const [data, setData] = useState<BurndownData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getSprintBurndown(sprintId)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [sprintId]);

  if (loading) {
    return (
      <div className="mt-3 flex h-[140px] items-center justify-center rounded-xl bg-[var(--surface)]">
        <p className="text-[10px] text-[var(--gray-text)]">Loading chart...</p>
      </div>
    );
  }

  if (!data || data.ideal.length === 0) {
    return (
      <div className="mt-3 flex h-[80px] items-center justify-center rounded-xl bg-[var(--surface)]">
        <p className="text-[10px] text-[var(--gray-text)]">Add sprint dates to see burndown.</p>
      </div>
    );
  }

  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const maxY = data.total > 0 ? data.total : 1;
  const n = data.ideal.length;

  const scaleX = (i: number) => PAD.left + (i / Math.max(n - 1, 1)) * plotW;
  const scaleY = (v: number) => PAD.top + plotH - (v / maxY) * plotH;

  const idealPts = data.ideal.map((p, i) => ({ x: scaleX(i), y: scaleY(p.remaining) }));
  const actualPts = data.actual.map((p, i) => ({ x: scaleX(i), y: scaleY(p.remaining) }));

  // Y axis ticks
  const ticks = [0, Math.round(maxY / 2), maxY];
  // X axis: first and last date label
  const firstDate = data.ideal[0]?.date.slice(5) ?? "";
  const lastDate = data.ideal[n - 1]?.date.slice(5) ?? "";

  const label = data.use_points ? "SP" : "cards";

  return (
    <div className="mt-3 rounded-xl bg-[var(--surface)] p-2">
      <p className="mb-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
        Burndown · {sprintName}
      </p>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible">
        {/* Grid lines */}
        {ticks.map((t) => (
          <line
            key={t}
            x1={PAD.left}
            x2={W - PAD.right}
            y1={scaleY(t)}
            y2={scaleY(t)}
            stroke="var(--stroke)"
            strokeWidth="0.8"
          />
        ))}

        {/* Y axis labels */}
        {ticks.map((t) => (
          <text
            key={t}
            x={PAD.left - 4}
            y={scaleY(t) + 3}
            textAnchor="end"
            fontSize="8"
            fill="var(--gray-text)"
          >
            {t}
          </text>
        ))}

        {/* X axis labels */}
        <text x={PAD.left} y={H - 4} fontSize="8" fill="var(--gray-text)">{firstDate}</text>
        <text x={W - PAD.right} y={H - 4} textAnchor="end" fontSize="8" fill="var(--gray-text)">{lastDate}</text>

        {/* Ideal line (dashed) */}
        <path
          d={toPath(idealPts)}
          fill="none"
          stroke="#94a3b8"
          strokeWidth="1.2"
          strokeDasharray="4 3"
        />

        {/* Actual line */}
        {actualPts.length > 1 && (
          <path
            d={toPath(actualPts)}
            fill="none"
            stroke="var(--primary-blue)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Actual endpoint dot */}
        {actualPts.length > 0 && (
          <circle
            cx={actualPts[actualPts.length - 1].x}
            cy={actualPts[actualPts.length - 1].y}
            r="3"
            fill="var(--primary-blue)"
          />
        )}
      </svg>

      {/* Legend */}
      <div className="mt-1 flex items-center gap-3">
        <span className="flex items-center gap-1 text-[9px] text-[var(--gray-text)]">
          <svg width="18" height="4"><line x1="0" y1="2" x2="18" y2="2" stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="4 3" /></svg>
          Ideal
        </span>
        <span className="flex items-center gap-1 text-[9px] text-[var(--primary-blue)]">
          <svg width="18" height="4"><line x1="0" y1="2" x2="18" y2="2" stroke="var(--primary-blue)" strokeWidth="2" /></svg>
          Actual
        </span>
        <span className="ml-auto text-[9px] text-[var(--gray-text)]">
          {data.completed}/{data.total} {label} done
        </span>
      </div>
    </div>
  );
};
