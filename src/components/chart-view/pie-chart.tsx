import { formatChartNumber, type CategoryDatum } from "@/utils/chart-data";
import { CHART_PALETTE, describeSlice } from "./chart-svg-utils";
import styles from "./chart-view.module.css";

interface PieChartProps {
  data: CategoryDatum[];
  hoveredIndex: number | null;
  onHover: (idx: number | null) => void;
}

const PIE_CX = 90;
const PIE_CY = 90;
const PIE_RADIUS = 78;

export function PieChart({ data, hoveredIndex, onHover }: PieChartProps) {
  const total = data.reduce((acc, d) => acc + d.value, 0);

  const slices = data.reduce<
    Array<{
      datum: CategoryDatum;
      color: string;
      startAngle: number;
      endAngle: number;
    }>
  >((acc, datum, i) => {
    const startAngle = acc.length === 0 ? 0 : acc[acc.length - 1].endAngle;
    const sweep = total > 0 ? (datum.value / total) * 360 : 0;
    acc.push({
      datum,
      color: CHART_PALETTE[i % CHART_PALETTE.length],
      startAngle,
      endAngle: startAngle + sweep,
    });
    return acc;
  }, []);

  return (
    <div className={styles.pieLayout}>
      <svg
        className={styles.pieSvg}
        viewBox="0 0 180 180"
        role="img"
        aria-label="Круговая диаграмма"
      >
        {slices.length === 1 ? (
          <circle
            cx={PIE_CX}
            cy={PIE_CY}
            r={PIE_RADIUS}
            fill={slices[0].color}
            onMouseEnter={() => onHover(0)}
            onMouseLeave={() => onHover(null)}
          >
            <title>{`${slices[0].datum.label}: ${formatChartNumber(slices[0].datum.value)} (100%)`}</title>
          </circle>
        ) : (
          slices.map((slice, i) => {
            const isHovered = hoveredIndex === i;
            return (
              <path
                key={`${slice.datum.label}-${i}`}
                d={describeSlice(
                  PIE_CX,
                  PIE_CY,
                  isHovered ? PIE_RADIUS + 4 : PIE_RADIUS,
                  slice.startAngle,
                  slice.endAngle,
                )}
                fill={slice.color}
                stroke="var(--color-bg-surface)"
                strokeWidth="1.5"
                opacity={hoveredIndex === null || isHovered ? 1 : 0.6}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => onHover(i)}
                onMouseLeave={() => onHover(null)}
              >
                <title>{`${slice.datum.label}: ${formatChartNumber(slice.datum.value)} (${slice.datum.percent.toFixed(1)}%)`}</title>
              </path>
            );
          })
        )}
      </svg>

      <div className={styles.legend}>
        {slices.map((slice, i) => (
          <div
            key={`${slice.datum.label}-${i}`}
            className={`${styles.legendItem} ${
              hoveredIndex === i ? styles.legendItemActive : ""
            }`}
            onMouseEnter={() => onHover(i)}
            onMouseLeave={() => onHover(null)}
          >
            <span
              className={styles.legendDot}
              style={{ backgroundColor: slice.color }}
            />
            <span className={styles.legendLabel} title={slice.datum.label}>
              {slice.datum.label}
            </span>
            <span className={styles.legendValue}>
              {formatChartNumber(slice.datum.value)} (
              {slice.datum.percent.toFixed(1)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
