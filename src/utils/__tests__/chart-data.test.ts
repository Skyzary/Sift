import { describe, expect, it } from "vitest";
import {
  buildCategoryData,
  buildHistogramData,
  buildPieData,
  isNumericColumn,
} from "@/utils/chart-data";

describe("chart-data utilities", () => {
  it("identifies numeric DuckDB column types", () => {
    expect(isNumericColumn({ column_name: "a", column_type: "BIGINT", null: "YES" })).toBe(true);
    expect(isNumericColumn({ column_name: "b", column_type: "DOUBLE", null: "YES" })).toBe(true);
    expect(isNumericColumn({ column_name: "c", column_type: "DECIMAL(10,2)", null: "YES" })).toBe(true);
    expect(isNumericColumn({ column_name: "d", column_type: "VARCHAR", null: "YES" })).toBe(false);
    expect(isNumericColumn({ column_name: "e", column_type: "DATE", null: "YES" })).toBe(false);
  });

  it("aggregates bar chart data by count, sum, and avg", () => {
    const rows = [
      { city: "Moscow", sales: 100 },
      { city: "Moscow", sales: 200 },
      { city: "Berlin", sales: 50 },
      { city: null, sales: 10 },
    ];

    const byCount = buildCategoryData(rows, "city", null, "count");
    expect(byCount.map((d) => [d.label, d.value])).toEqual([
      ["Moscow", 2],
      ["Berlin", 1],
      ["(NULL)", 1],
    ]);

    const bySum = buildCategoryData(rows, "city", "sales", "sum");
    expect(bySum.map((d) => [d.label, d.value])).toEqual([
      ["Moscow", 300],
      ["Berlin", 50],
      ["(NULL)", 10],
    ]);

    const byAvg = buildCategoryData(rows, "city", "sales", "avg");
    expect(byAvg.map((d) => [d.label, d.value])).toEqual([
      ["Moscow", 150],
      ["Berlin", 50],
      ["(NULL)", 10],
    ]);
  });

  it("groups overflow slices into 'Прочие' for pie chart", () => {
    const rows = [
      { cat: "A", v: 50 },
      { cat: "B", v: 30 },
      { cat: "C", v: 15 },
      { cat: "D", v: 5 },
    ];
    const pie = buildPieData(rows, "cat", "v", "sum", 3);
    expect(pie.map((d) => [d.label, d.value])).toEqual([
      ["A", 50],
      ["B", 30],
      ["Прочие", 20],
    ]);
    expect(Math.round(pie.reduce((acc, d) => acc + d.percent, 0))).toBe(100);
  });

  it("builds histogram bins and handles constant values", () => {
    const rows = [
      { score: 0 },
      { score: 10 },
      { score: 25 },
      { score: 50 },
      { score: 100 },
      { score: null },
    ];
    const bins = buildHistogramData(rows, "score", 4);
    expect(bins).toHaveLength(4);
    expect(bins.reduce((acc, b) => acc + b.count, 0)).toBe(5);

    const constantBins = buildHistogramData([{ x: 42 }, { x: 42 }], "x", 5);
    expect(constantBins).toEqual([
      { label: "42", start: 42, end: 42, count: 2 },
    ]);
  });

  it("sorts category data by value and label while keeping 'Прочие' last", () => {
    const rows = [
      { cat: "B", v: 30 },
      { cat: "A", v: 10 },
      { cat: "C", v: 50 },
      { cat: "D", v: 5 },
    ];

    expect(
      buildCategoryData(rows, "cat", "v", "sum", 15, "value-asc").map(
        (d) => d.label,
      ),
    ).toEqual(["D", "A", "B", "C"]);

    expect(
      buildCategoryData(rows, "cat", "v", "sum", 15, "label-asc").map(
        (d) => d.label,
      ),
    ).toEqual(["A", "B", "C", "D"]);

    expect(
      buildCategoryData(rows, "cat", "v", "sum", 15, "label-desc").map(
        (d) => d.label,
      ),
    ).toEqual(["D", "C", "B", "A"]);

    // При ограничении maxItems=3: топ-2 по значению (C=50, B=30), хвост -> Прочие (15),
    // затем основные сортируются по названию (B, C), а «Прочие» остаётся в конце
    expect(
      buildCategoryData(rows, "cat", "v", "sum", 3, "label-asc").map((d) => [
        d.label,
        d.value,
      ]),
    ).toEqual([
      ["B", 30],
      ["C", 50],
      ["Прочие", 15],
    ]);
  });
});
