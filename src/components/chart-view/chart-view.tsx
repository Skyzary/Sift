import { useMemo, useState } from "react";
import type { ColumnSchema } from "@/services/dataset-service";
import {
  buildCategoryData,
  buildHistogramData,
  buildPieData,
  formatChartNumber,
  isNumericColumn,
  type AggregationMode,
  type ChartSortBy,
  type ChartType,
} from "@/utils/chart-data";
import { BarChart } from "./bar-chart";
import { ChartControls } from "./chart-controls";
import { HistogramChart } from "./histogram-chart";
import { PieChart } from "./pie-chart";
import styles from "./chart-view.module.css";

interface ChartViewProps {
  rows: Record<string, unknown>[];
  schema: ColumnSchema[];
}

export function ChartView({ rows, schema }: ChartViewProps) {
  const [chartType, setChartType] = useState<ChartType>("bar");
  const [aggregation, setAggregation] = useState<AggregationMode>("count");
  const [sortBy, setSortBy] = useState<ChartSortBy>("value-desc");
  const [binCount, setBinCount] = useState<number>(10);
  const [selectedCategoryCol, setSelectedCategoryCol] = useState<string>("");
  const [selectedValueCol, setSelectedValueCol] = useState<string>("");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const numericColumns = useMemo(
    () => schema.filter(isNumericColumn),
    [schema],
  );

  const defaultCategoryCol = useMemo(() => {
    const nonNumeric = schema.find((c) => !isNumericColumn(c));
    return nonNumeric?.column_name ?? schema[0]?.column_name ?? "";
  }, [schema]);

  const defaultNumericCol = numericColumns[0]?.column_name ?? "";

  const categoryCol = schema.some((c) => c.column_name === selectedCategoryCol)
    ? selectedCategoryCol
    : defaultCategoryCol;

  const valueCol = numericColumns.some((c) => c.column_name === selectedValueCol)
    ? selectedValueCol
    : defaultNumericCol;

  const barData = useMemo(
    () =>
      chartType === "bar"
        ? buildCategoryData(
            rows,
            categoryCol,
            valueCol || null,
            aggregation,
            15,
            sortBy,
          )
        : [],
    [chartType, rows, categoryCol, valueCol, aggregation, sortBy],
  );

  const pieData = useMemo(
    () =>
      chartType === "pie"
        ? buildPieData(
            rows,
            categoryCol,
            valueCol || null,
            aggregation,
            8,
            sortBy,
          )
        : [],
    [chartType, rows, categoryCol, valueCol, aggregation, sortBy],
  );

  const histogramBins = useMemo(
    () =>
      chartType === "histogram" && valueCol
        ? buildHistogramData(rows, valueCol, binCount)
        : [],
    [chartType, rows, valueCol, binCount],
  );

  const tooltipText = useMemo(() => {
    if (hoveredIndex === null) return null;
    if (chartType === "bar" && barData[hoveredIndex]) {
      const d = barData[hoveredIndex];
      return `${d.label}: ${formatChartNumber(d.value)}`;
    }
    if (chartType === "pie" && pieData[hoveredIndex]) {
      const d = pieData[hoveredIndex];
      return `${d.label}: ${formatChartNumber(d.value)} (${d.percent.toFixed(1)}%)`;
    }
    if (chartType === "histogram" && histogramBins[hoveredIndex]) {
      const b = histogramBins[hoveredIndex];
      return `[${b.label}]: ${b.count}`;
    }
    return null;
  }, [hoveredIndex, chartType, barData, pieData, histogramBins]);

  const handleChartTypeChange = (type: ChartType) => {
    setChartType(type);
    setHoveredIndex(null);
  };

  return (
    <div className={styles.container}>
      <ChartControls
        chartType={chartType}
        onChartTypeChange={handleChartTypeChange}
        schema={schema}
        numericColumns={numericColumns}
        categoryCol={categoryCol}
        onCategoryColChange={setSelectedCategoryCol}
        valueCol={valueCol}
        onValueColChange={setSelectedValueCol}
        aggregation={aggregation}
        onAggregationChange={setAggregation}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        binCount={binCount}
        onBinCountChange={setBinCount}
        tooltipText={tooltipText}
      />

      <div className={styles.body}>
        {rows.length === 0 ? (
          <div className={styles.empty}>Нет строк для построения диаграммы</div>
        ) : chartType === "bar" ? (
          barData.length === 0 ? (
            <div className={styles.empty}>Нет данных для столбчатой диаграммы</div>
          ) : (
            <BarChart
              data={barData}
              hoveredIndex={hoveredIndex}
              onHover={setHoveredIndex}
            />
          )
        ) : chartType === "pie" ? (
          pieData.length === 0 ? (
            <div className={styles.empty}>
              Нет положительных значений для круговой диаграммы
            </div>
          ) : (
            <PieChart
              data={pieData}
              hoveredIndex={hoveredIndex}
              onHover={setHoveredIndex}
            />
          )
        ) : histogramBins.length === 0 ? (
          <div className={styles.empty}>
            Выберите числовую колонку для построения гистограммы
          </div>
        ) : (
          <HistogramChart
            bins={histogramBins}
            hoveredIndex={hoveredIndex}
            onHover={setHoveredIndex}
          />
        )}
      </div>
    </div>
  );
}
