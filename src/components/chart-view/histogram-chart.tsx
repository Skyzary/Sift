import { formatChartNumber, type HistogramBin } from "@/utils/chart-data";
import {
  CARTESIAN_HEIGHT,
  CARTESIAN_PAD,
  CARTESIAN_WIDTH,
  Y_AXIS_TICKS,
  truncateLabel,
} from "./chart-svg-utils";
import styles from "./chart-view.module.css";

interface HistogramChartProps {
  bins: HistogramBin[];
  hoveredIndex: number | null;
  onHover: (idx: number | null) => void;
}

export function HistogramChart({
  bins,
  hoveredIndex,
  onHover,
}: HistogramChartProps) {
  const plotW = CARTESIAN_WIDTH - CARTESIAN_PAD.left - CARTESIAN_PAD.right;
  const plotH = CARTESIAN_HEIGHT - CARTESIAN_PAD.top - CARTESIAN_PAD.bottom;

  const maxCount = Math.max(...bins.map((b) => b.count), 1);
  const binW = plotW / bins.length;
  const labelStep = Math.max(1, Math.ceil(bins.length / 6));

  return (
    <svg
      className={styles.svg}
      viewBox={`0 0 ${CARTESIAN_WIDTH} ${CARTESIAN_HEIGHT}`}
      role="img"
      aria-label="Гистограмма"
    >
      {Y_AXIS_TICKS.map((t) => {
        const y = CARTESIAN_PAD.top + plotH * (1 - t);
        return (
          <g key={t}>
            <line
              x1={CARTESIAN_PAD.left}
              y1={y}
              x2={CARTESIAN_WIDTH - CARTESIAN_PAD.right}
              y2={y}
              stroke="var(--color-border-subtle)"
              strokeDasharray={t === 0 ? undefined : "3 3"}
            />
            <text
              x={CARTESIAN_PAD.left - 6}
              y={y + 3}
              textAnchor="end"
              fontSize="10"
              fill="var(--color-text-muted)"
            >
              {formatChartNumber(Math.round(maxCount * t))}
            </text>
          </g>
        );
      })}

      {bins.map((bin, i) => {
        const h = (bin.count / maxCount) * plotH;
        const x = CARTESIAN_PAD.left + i * binW;
        const y = CARTESIAN_PAD.top + plotH - h;
        const isHovered = hoveredIndex === i;

        return (
          <g
            key={`${bin.label}-${i}`}
            onMouseEnter={() => onHover(i)}
            onMouseLeave={() => onHover(null)}
            style={{ cursor: "pointer" }}
          >
            <rect
              x={x + 1}
              y={y}
              width={Math.max(binW - 2, 2)}
              height={Math.max(h, bin.count > 0 ? 1 : 0)}
              rx={2}
              fill={isHovered ? "var(--color-accent-hover)" : "#0ea5e9"}
              opacity={hoveredIndex === null || isHovered ? 1 : 0.55}
            >
              <title>{`${bin.label}: ${bin.count}`}</title>
            </rect>
            {i % labelStep === 0 && (
              <text
                x={x + binW / 2}
                y={CARTESIAN_HEIGHT - CARTESIAN_PAD.bottom + 14}
                textAnchor="middle"
                fontSize="10"
                fill="var(--color-text-secondary)"
              >
                {truncateLabel(bin.label, 12)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
