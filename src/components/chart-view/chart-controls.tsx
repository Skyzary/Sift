import { BarChart2, ChartColumn, PieChart as PieChartIcon } from "lucide-react";
import type { ColumnSchema } from "@/services/dataset-service";
import type { AggregationMode, ChartSortBy, ChartType } from "@/utils/chart-data";
import styles from "./chart-view.module.css";

interface ChartControlsProps {
  chartType: ChartType;
  onChartTypeChange: (type: ChartType) => void;
  schema: ColumnSchema[];
  numericColumns: ColumnSchema[];
  categoryCol: string;
  onCategoryColChange: (col: string) => void;
  valueCol: string;
  onValueColChange: (col: string) => void;
  aggregation: AggregationMode;
  onAggregationChange: (mode: AggregationMode) => void;
  sortBy: ChartSortBy;
  onSortByChange: (sort: ChartSortBy) => void;
  binCount: number;
  onBinCountChange: (count: number) => void;
  tooltipText: string | null;
}

const CHART_TYPES: ReadonlyArray<{ id: ChartType; label: string }> = [
  { id: "bar", label: "Столбчатая" },
  { id: "pie", label: "Круговая" },
  { id: "histogram", label: "Гистограмма" },
];

const BIN_OPTIONS = [5, 8, 10, 15, 20] as const;

export function ChartControls({
  chartType,
  onChartTypeChange,
  schema,
  numericColumns,
  categoryCol,
  onCategoryColChange,
  valueCol,
  onValueColChange,
  aggregation,
  onAggregationChange,
  sortBy,
  onSortByChange,
  binCount,
  onBinCountChange,
  tooltipText,
}: ChartControlsProps) {
  return (
    <div className={styles.controls}>
      <div className={styles.typeSwitch} role="group" aria-label="Тип диаграммы">
        {CHART_TYPES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`${styles.typeBtn} ${
              chartType === item.id ? styles.typeBtnActive : ""
            }`}
            onClick={() => onChartTypeChange(item.id)}
          >
            {item.id === "bar" ? (
              <ChartColumn size={13} />
            ) : item.id === "pie" ? (
              <PieChartIcon size={13} />
            ) : (
              <BarChart2 size={13} />
            )}
            {item.label}
          </button>
        ))}
      </div>

      {chartType === "histogram" ? (
        <>
          <label className={styles.controlGroup}>
            Колонка
            <select
              className={styles.select}
              value={valueCol}
              onChange={(e) => onValueColChange(e.target.value)}
              disabled={numericColumns.length === 0}
            >
              {numericColumns.length === 0 ? (
                <option value="">Нет числовых колонок</option>
              ) : (
                numericColumns.map((col) => (
                  <option key={col.column_name} value={col.column_name}>
                    {col.column_name}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className={styles.controlGroup}>
            Интервалы
            <select
              className={styles.select}
              value={binCount}
              onChange={(e) => onBinCountChange(Number(e.target.value))}
            >
              {BIN_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <>
          <label className={styles.controlGroup}>
            Категория
            <select
              className={styles.select}
              value={categoryCol}
              onChange={(e) => onCategoryColChange(e.target.value)}
            >
              {schema.map((col) => (
                <option key={col.column_name} value={col.column_name}>
                  {col.column_name}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.controlGroup}>
            Метрика
            <select
              className={styles.select}
              value={aggregation}
              onChange={(e) =>
                onAggregationChange(e.target.value as AggregationMode)
              }
            >
              <option value="count">Количество (COUNT)</option>
              <option value="sum" disabled={numericColumns.length === 0}>
                Сумма (SUM)
              </option>
              <option value="avg" disabled={numericColumns.length === 0}>
                Среднее (AVG)
              </option>
            </select>
          </label>

          {aggregation !== "count" && numericColumns.length > 0 && (
            <label className={styles.controlGroup}>
              Значение
              <select
                className={styles.select}
                value={valueCol}
                onChange={(e) => onValueColChange(e.target.value)}
              >
                {numericColumns.map((col) => (
                  <option key={col.column_name} value={col.column_name}>
                    {col.column_name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className={styles.controlGroup}>
            Сортировка
            <select
              className={styles.select}
              value={sortBy}
              onChange={(e) => onSortByChange(e.target.value as ChartSortBy)}
            >
              <option value="value-desc">По значению ↓</option>
              <option value="value-asc">По значению ↑</option>
              <option value="label-asc">По названию А–Я</option>
              <option value="label-desc">По названию Я–А</option>
            </select>
          </label>
        </>
      )}

      {tooltipText && <span className={styles.tooltipBar}>{tooltipText}</span>}
    </div>
  );
}
