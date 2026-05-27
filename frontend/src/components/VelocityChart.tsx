"use client";

import { useEffect, useState } from "react";
import { getSprintVelocity, type VelocityPoint } from "@/lib/api";

interface Props {
  boardId?: number;
}

const BAR_W = 28;
const BAR_GAP = 12;
const H = 120;
const PAD_TOP = 12;
const PAD_BOTTOM = 28;
const PAD_LEFT = 28;
const PAD_RIGHT = 8;
const PLOT_H = H - PAD_TOP - PAD_BOTTOM;

export const VelocityChart = ({ boardId }: Props) => {
  const [data, setData] = useState<VelocityPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getSprintVelocity(boardId)
      .then(setData)
      .catch(() => setData([]))
      .finally(() => setLoading(false));
  }, [boardId]);

  if (loading) {
    return (
      <div className="flex h-[80px] items-center justify-center rounded-xl bg-[var(--surface)]">
        <p className="text-[10px] text-[var(--gray-text)]">Loading velocity...</p>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="flex h-[60px] items-center justify-center rounded-xl bg-[var(--surface)]">
        <p className="text-[10px] text-[var(--gray-text)]">Complete sprints to see velocity.</p>
      </div>
    );
  }

  const usePoints = data.some((d) => d.total_points > 0);
  const values = data.map((d) => (usePoints ? d.completed_points : d.completed_cards));
  const maxVal = Math.max(...values, 1);

  const totalW = PAD_LEFT + data.length * (BAR_W + BAR_GAP) - BAR_GAP + PAD_RIGHT;

  const barH = (v: number) => (v / maxVal) * PLOT_H;
  const barY = (v: number) => PAD_TOP + PLOT_H - barH(v);
  const barX = (i: number) => PAD_LEFT + i * (BAR_W + BAR_GAP);

  const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);

  return (
    <div className="mt-3 rounded-xl bg-[var(--surface)] p-2">
      <div className="flex items-center justify-between mb-1">
        <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
          Sprint Velocity
        </p>
        <span className="text-[9px] text-[var(--gray-text)]">
          avg {avg} {usePoints ? "SP" : "cards"}
        </span>
      </div>
      <div className="overflow-x-auto">
        <svg width={totalW} height={H} className="overflow-visible">
          {/* Y-axis ticks */}
          {[0, Math.round(maxVal / 2), maxVal].map((t) => (
            <g key={t}>
              <line
                x1={PAD_LEFT - 2}
                x2={totalW - PAD_RIGHT}
                y1={PAD_TOP + PLOT_H - (t / maxVal) * PLOT_H}
                y2={PAD_TOP + PLOT_H - (t / maxVal) * PLOT_H}
                stroke="var(--stroke)"
                strokeWidth="0.8"
              />
              <text
                x={PAD_LEFT - 4}
                y={PAD_TOP + PLOT_H - (t / maxVal) * PLOT_H + 3}
                textAnchor="end"
                fontSize="8"
                fill="var(--gray-text)"
              >
                {t}
              </text>
            </g>
          ))}

          {/* Average line */}
          {values.length > 1 && (
            <line
              x1={PAD_LEFT}
              x2={totalW - PAD_RIGHT}
              y1={barY(avg)}
              y2={barY(avg)}
              stroke="var(--accent-yellow)"
              strokeWidth="1"
              strokeDasharray="3 2"
            />
          )}

          {/* Bars */}
          {data.map((d, i) => {
            const v = usePoints ? d.completed_points : d.completed_cards;
            const x = barX(i);
            const h = Math.max(barH(v), 2);
            const y = barY(v);
            const shortName = d.name.length > 7 ? d.name.slice(0, 6) + "…" : d.name;
            return (
              <g key={d.id}>
                <rect
                  x={x}
                  y={y}
                  width={BAR_W}
                  height={h}
                  rx="4"
                  fill="var(--primary-blue)"
                  opacity="0.85"
                />
                {v > 0 && (
                  <text
                    x={x + BAR_W / 2}
                    y={y - 3}
                    textAnchor="middle"
                    fontSize="8"
                    fontWeight="600"
                    fill="var(--primary-blue)"
                  >
                    {v}
                  </text>
                )}
                <text
                  x={x + BAR_W / 2}
                  y={H - 4}
                  textAnchor="middle"
                  fontSize="7"
                  fill="var(--gray-text)"
                >
                  {shortName}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
