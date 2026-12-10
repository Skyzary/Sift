import { formatChartNumber, type CategoryDatum } from "@/utils/chart-data";
import {
  CARTESIAN_HEIGHT,
  CARTESIAN_PAD,
  CARTESIAN_WIDTH,
  Y_AXIS_TICKS,
  truncateLabel,
} from "./chart-svg-utils";
import styles from "./chart-view.module.css";

interface BarChartProps {
  data: CategoryDatum[];
  hoveredIndex: number | null;
  onHover: (idx: number | null) => void;
}

export function BarChart({ data, hoveredIndex, onHover }: BarChartProps) {
  const plotW = CARTESIAN_WIDTH - CARTESIAN_PAD.left - CARTESIAN_PAD.right;
  const plotH = CARTESIAN_HEIGHT - CARTESIAN_PAD.top - CARTESIAN_PAD.bottom;

  const maxVal = Math.max(...data.map((d) => Math.max(0, d.value)), 1);
  const slotW = plotW / data.length;
  const barW = Math.max(8, Math.min(44, slotW * 0.68));

  return (
    <svg
      className={styles.svg}
      viewBox={`0 0 ${CARTESIAN_WIDTH} ${CARTESIAN_HEIGHT}`}
      role="img"
      aria-label="Столбчатая диаграмма"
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
              {formatChartNumber(maxVal * t)}
            </text>
          </g>
        );
      })}

      {data.map((d, i) => {
        const val = Math.max(0, d.value);
        const h = (val / maxVal) * plotH;
        const x = CARTESIAN_PAD.left + i * slotW + (slotW - barW) / 2;
        const y = CARTESIAN_PAD.top + plotH - h;
        const isHovered = hoveredIndex === i;

        return (
          <g
            key={`${d.label}-${i}`}
            onMouseEnter={() => onHover(i)}
            onMouseLeave={() => onHover(null)}
            style={{ cursor: "pointer" }}
          >
            <rect
              x={x}
              y={y}
              width={barW}
              height={Math.max(h, 1)}
              rx={3}
              fill={
                isHovered ? "var(--color-accent-hover)" : "var(--color-accent)"
              }
              opacity={hoveredIndex === null || isHovered ? 1 : 0.55}
            >
              <title>{`${d.label}: ${formatChartNumber(d.value)}`}</title>
            </rect>
            <text
              x={x + barW / 2}
              y={CARTESIAN_HEIGHT - CARTESIAN_PAD.bottom + 14}
              textAnchor="middle"
              fontSize="10"
              fill="var(--color-text-secondary)"
            >
              {truncateLabel(d.label, data.length > 10 ? 8 : 12)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
