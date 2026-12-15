import { describe, expect, it } from "vitest";
import { filterTableRows, splitHighlightSegments } from "@/utils/table-search";

describe("table-search utilities", () => {
  const rows = [
    { id: 1n, city: "Moscow", meta: { tag: "vip" } },
    { id: 2n, city: "Berlin", meta: null },
    { id: 3n, city: "New York", meta: { tag: "regular" } },
  ];
  const cols = ["id", "city", "meta"];

  it("filters rows case-insensitively across all columns", () => {
    expect(filterTableRows(rows, cols, "")).toHaveLength(3);
    expect(filterTableRows(rows, cols, "   ")).toHaveLength(3);

    expect(
      filterTableRows(rows, cols, "ber").map((r) => r.city),
    ).toEqual(["Berlin"]);

    expect(
      filterTableRows(rows, cols, "VIP").map((r) => r.city),
    ).toEqual(["Moscow"]);

    expect(
      filterTableRows(rows, cols, "3").map((r) => r.city),
    ).toEqual(["New York"]);
  });

  it("splits text into highlight segments preserving original casing", () => {
    expect(splitHighlightSegments("Moscow", "osc")).toEqual([
      { text: "M", match: false },
      { text: "osc", match: true },
      { text: "ow", match: false },
    ]);

    expect(splitHighlightSegments("abABab", "ab")).toEqual([
      { text: "ab", match: true },
      { text: "AB", match: true },
      { text: "ab", match: true },
    ]);

    expect(splitHighlightSegments("Berlin", "")).toEqual([
      { text: "Berlin", match: false },
    ]);
  });
});
