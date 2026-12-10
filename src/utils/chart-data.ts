import type { ColumnSchema } from "@/services/dataset-service";

export type ChartType = "bar" | "pie" | "histogram";
export type AggregationMode = "count" | "sum" | "avg";
export type ChartSortBy =
  | "value-desc"
  | "value-asc"
  | "label-asc"
  | "label-desc";

export interface CategoryDatum {
  label: string;
  value: number;
  percent: number;
}

export interface HistogramBin {
  label: string;
  start: number;
  end: number;
  count: number;
}

const NUMERIC_TYPE_PATTERN =
  /^(TINYINT|SMALLINT|INTEGER|INT|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|UHUGEINT|FLOAT|DOUBLE|REAL|DECIMAL|NUMERIC)/i;

export function isNumericColumn(col: ColumnSchema): boolean {
  return NUMERIC_TYPE_PATTERN.test(col.column_type.trim());
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "bigint") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toCategoryLabel(value: unknown): string {
  if (value === null || value === undefined) {
    return "(NULL)";
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value, (_, v: unknown) =>
        typeof v === "bigint" ? v.toString() : v,
      );
    } catch {
      return String(value);
    }
  }
  const str = String(value).trim();
  return str === "" ? "(пусто)" : str;
}

export function formatChartNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
  if (Number.isInteger(value)) return String(value);
  return Number(value.toFixed(2)).toString();
}

function compareItems(
  a: { label: string; value: number },
  b: { label: string; value: number },
  sortBy: ChartSortBy,
): number {
  switch (sortBy) {
    case "value-desc":
      return b.value - a.value;
    case "value-asc":
      return a.value - b.value;
    case "label-asc":
      return a.label.localeCompare(b.label, undefined, { numeric: true });
    case "label-desc":
      return b.label.localeCompare(a.label, undefined, { numeric: true });
  }
}

export function buildCategoryData(
  rows: Record<string, unknown>[],
  categoryCol: string,
  valueCol: string | null,
  aggregation: AggregationMode,
  maxItems = 15,
  sortBy: ChartSortBy = "value-desc",
): CategoryDatum[] {
  if (!categoryCol || rows.length === 0) return [];

  const groups = new Map<string, { sum: number; count: number }>();

  for (const row of rows) {
    const key = toCategoryLabel(row[categoryCol]);
    const entry = groups.get(key) ?? { sum: 0, count: 0 };

    if (aggregation === "count") {
      entry.count += 1;
      entry.sum += 1;
    } else if (valueCol) {
      const num = toFiniteNumber(row[valueCol]);
      if (num !== null) {
        entry.sum += num;
        entry.count += 1;
      }
    }

    groups.set(key, entry);
  }

  const items: { label: string; value: number }[] = [];
  for (const [label, { sum, count }] of groups.entries()) {
    if (count === 0) continue;
    const value =
      aggregation === "count"
        ? count
        : aggregation === "sum"
          ? sum
          : sum / count;
    items.push({ label, value });
  }

  // Сначала отбираем крупнейшие категории, чтобы в «Прочие» попадал именно хвост
  items.sort((a, b) => compareItems(a, b, "value-desc"));

  let mainItems = items;
  let otherItem: { label: string; value: number } | null = null;

  if (items.length > maxItems && maxItems > 1) {
    mainItems = items.slice(0, maxItems - 1);
    const tail = items.slice(maxItems - 1);
    const tailValue =
      aggregation === "avg"
        ? tail.reduce((acc, item) => acc + item.value, 0) / tail.length
        : tail.reduce((acc, item) => acc + item.value, 0);
    otherItem = { label: "Прочие", value: tailValue };
  }

  mainItems.sort((a, b) => compareItems(a, b, sortBy));
  const finalItems = otherItem ? [...mainItems, otherItem] : mainItems;

  const total = finalItems.reduce((acc, item) => acc + Math.max(0, item.value), 0);
  return finalItems.map((item) => ({
    label: item.label,
    value: item.value,
    percent: total > 0 ? (Math.max(0, item.value) / total) * 100 : 0,
  }));
}

export function buildPieData(
  rows: Record<string, unknown>[],
  categoryCol: string,
  valueCol: string | null,
  aggregation: AggregationMode,
  maxSlices = 8,
  sortBy: ChartSortBy = "value-desc",
): CategoryDatum[] {
  return buildCategoryData(
    rows,
    categoryCol,
    valueCol,
    aggregation,
    maxSlices,
    sortBy,
  ).filter((d) => d.value > 0);
}

export function buildHistogramData(
  rows: Record<string, unknown>[],
  numericCol: string,
  binCount = 10,
): HistogramBin[] {
  if (!numericCol || rows.length === 0) return [];

  const values: number[] = [];
  for (const row of rows) {
    const n = toFiniteNumber(row[numericCol]);
    if (n !== null) {
      values.push(n);
    }
  }

  if (values.length === 0) return [];

  let min = values[0];
  let max = values[0];
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }

  if (min === max) {
    return [
      {
        label: formatChartNumber(min),
        start: min,
        end: max,
        count: values.length,
      },
    ];
  }

  const safeBins = Math.max(2, Math.min(30, Math.floor(binCount)));
  const step = (max - min) / safeBins;
  const counts = new Array<number>(safeBins).fill(0);

  for (const v of values) {
    const idx = Math.min(safeBins - 1, Math.floor((v - min) / step));
    counts[idx] += 1;
  }

  return counts.map((count, i) => {
    const start = min + i * step;
    const end = i === safeBins - 1 ? max : min + (i + 1) * step;
    return {
      label: `${formatChartNumber(start)}–${formatChartNumber(end)}`,
      start,
      end,
      count,
    };
  });
}
