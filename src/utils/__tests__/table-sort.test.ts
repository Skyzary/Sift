import { describe, expect, it } from "vitest";
import { sortTableRows, toggleColumnSort } from "@/utils/table-sort";

describe("table-sort utilities", () => {
  it("sorts numbers, bigints, strings, and keeps NULLs last", () => {
    const rows = [
      { id: 3n, name: "Item 10", score: null },
      { id: 1n, name: "Item 2", score: 20 },
      { id: 2n, name: "Item 1", score: 5 },
    ];

    expect(
      sortTableRows(rows, [{ column: "id", direction: "asc" }]).map((r) => r.id),
    ).toEqual([1n, 2n, 3n]);

    expect(
      sortTableRows(rows, [{ column: "name", direction: "asc" }]).map(
        (r) => r.name,
      ),
    ).toEqual(["Item 1", "Item 2", "Item 10"]);

    expect(
      sortTableRows(rows, [{ column: "score", direction: "desc" }]).map(
        (r) => r.score,
      ),
    ).toEqual([20, 5, null]);
  });

  it("supports multi-column sorting", () => {
    const rows = [
      { city: "Berlin", age: 30 },
      { city: "Moscow", age: 25 },
      { city: "Berlin", age: 20 },
      { city: "Moscow", age: 40 },
    ];

    const sorted = sortTableRows(rows, [
      { column: "city", direction: "asc" },
      { column: "age", direction: "desc" },
    ]);

    expect(sorted).toEqual([
      { city: "Berlin", age: 30 },
      { city: "Berlin", age: 20 },
      { city: "Moscow", age: 40 },
      { city: "Moscow", age: 25 },
    ]);
  });

  it("cycles single and multi-column sort rules with toggleColumnSort", () => {
    let rules = toggleColumnSort([], "a", false);
    expect(rules).toEqual([{ column: "a", direction: "asc" }]);

    rules = toggleColumnSort(rules, "a", false);
    expect(rules).toEqual([{ column: "a", direction: "desc" }]);

    rules = toggleColumnSort(rules, "a", false);
    expect(rules).toEqual([]);

    rules = toggleColumnSort([{ column: "a", direction: "asc" }], "b", true);
    expect(rules).toEqual([
      { column: "a", direction: "asc" },
      { column: "b", direction: "asc" },
    ]);

    rules = toggleColumnSort(rules, "b", true);
    expect(rules).toEqual([
      { column: "a", direction: "asc" },
      { column: "b", direction: "desc" },
    ]);

    rules = toggleColumnSort(rules, "b", true);
    expect(rules).toEqual([{ column: "a", direction: "asc" }]);
  });
});
