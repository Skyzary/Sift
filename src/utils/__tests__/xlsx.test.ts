import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { isXlsxFile, rowsToXlsxBuffer, xlsxToCsvFile } from "@/utils/xlsx";
import { ExportService } from "@/services/export-service";
import type { GraphNode } from "@/engine/types";

describe("xlsx utils", () => {
  it("recognizes .xlsx file names case-insensitively", () => {
    expect(isXlsxFile("sales.xlsx")).toBe(true);
    expect(isXlsxFile("REPORT.XLSX")).toBe(true);
    expect(isXlsxFile("sales.csv")).toBe(false);
    expect(isXlsxFile("sales.parquet")).toBe(false);
  });

  it("round-trips rows through XLSX buffer and xlsxToCsvFile", async () => {
    const buffer = rowsToXlsxBuffer([
      { id: 1n, name: "Alice", score: 95.5, meta: { role: "admin" } },
      { id: 2n, name: "Bob", score: null, meta: null },
    ]);

    const xlsxFile = new File([buffer], "report.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const csvFile = await xlsxToCsvFile(xlsxFile);
    expect(csvFile.name).toBe("report.csv");

    const text = await csvFile.text();
    const lines = text.trim().split(/\r?\n/);
    expect(lines[0]).toBe("id,name,score,meta");
    expect(lines[1]).toContain("1,Alice,95.5");
    expect(lines[2]).toContain("2,Bob");
  });

  it("exports a pipeline node to xlsx via ExportService", async () => {
    const query = vi.fn(async <T = Record<string, unknown>>() => [
      { id: 10n, city: "Moscow" },
      { id: 20n, city: "Berlin" },
    ] as T[]);
    const duckDB = {
      query,
      copyFileToBuffer: vi.fn(),
      dropFile: vi.fn(),
    };
    const pipelineService = {
      materializeForTarget: vi.fn(async () => new Map()),
      resolveInputColumns: vi.fn(async () => new Map()),
    };

    const service = new ExportService(
      duckDB as unknown as ConstructorParameters<typeof ExportService>[0],
      pipelineService,
    );
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "a.csv", fileName: "a.csv" },
      },
    ];

    const { fileName, blob } = await service.exportNode(nodes, [], "src", "xlsx");
    expect(fileName).toMatch(/^sift_export_\d+\.xlsx$/);
    expect(blob.type).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(duckDB.copyFileToBuffer).not.toHaveBeenCalled();

    const wb = XLSX.read(await blob.arrayBuffer(), { type: "array" });
    expect(wb.SheetNames).toEqual(["Result"]);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets["Result"]);
    expect(rows).toEqual([
      { id: 10, city: "Moscow" },
      { id: 20, city: "Berlin" },
    ]);
  });
});
