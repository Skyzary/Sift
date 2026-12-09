import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildExportStatements } from "@/services/export-service";
import {
  SerializedGraphSchema,
  serializeGraph,
} from "../graph-schema";
import { TestDuck } from "./duck";

describe("PR E: graph-schema & export SQL", () => {
  let duck: TestDuck;
  let exportDir: string;
  let sampleCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    exportDir = mkdtempSync(join(tmpdir(), "sift-export-"));
    sampleCsv = duck.writeCsv(
      "items.csv",
      ["id,name,price", "1,Alpha,10.5", "2,Beta,20"].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
    rmSync(exportDir, { recursive: true, force: true });
  });

  it("serializes and validates graph with zod", () => {
    const graph = serializeGraph(
      [
        {
          id: "n1",
          type: "source",
          position: { x: 10, y: 20 },
          data: { kind: "source", label: "items.csv", fileName: "items.csv" },
        },
      ],
      [
        {
          id: "e1",
          source: "n1",
          target: "n2",
          sourceHandle: "out",
          targetHandle: "in",
        },
      ],
    );

    const parsed = SerializedGraphSchema.safeParse(graph);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.version).toBe(1);
      expect(parsed.data.nodes).toHaveLength(1);
      expect(parsed.data.edges).toHaveLength(1);
    }

    const invalid = SerializedGraphSchema.safeParse({ version: 2, nodes: [] });
    expect(invalid.success).toBe(false);
  });

  it("exports CSV, Parquet, JSON, and .duckdb via DuckDB SQL", async () => {
    const baseSql = `SELECT * FROM '${sampleCsv.replace(/'/g, "''")}'`;

    const csvPath = join(exportDir, "out.csv");
    for (const stmt of buildExportStatements(baseSql, csvPath, "csv")) {
      await duck.query(stmt);
    }
    expect(readFileSync(csvPath, "utf8")).toContain("Alpha");

    const pqPath = join(exportDir, "out.parquet");
    for (const stmt of buildExportStatements(baseSql, pqPath, "parquet")) {
      await duck.query(stmt);
    }
    expect(existsSync(pqPath)).toBe(true);
    const pqRows = await duck.query<{ name: string }>(
      `SELECT * FROM read_parquet('${pqPath.replace(/'/g, "''")}')`,
    );
    expect(pqRows.map((r) => r.name)).toEqual(["Alpha", "Beta"]);

    const jsonPath = join(exportDir, "out.json");
    for (const stmt of buildExportStatements(baseSql, jsonPath, "json")) {
      await duck.query(stmt);
    }
    const parsedJson = JSON.parse(readFileSync(jsonPath, "utf8")) as {
      name: string;
    }[];
    expect(parsedJson.map((r) => r.name)).toEqual(["Alpha", "Beta"]);

    const dbPath = join(exportDir, "out.duckdb");
    for (const stmt of buildExportStatements(baseSql, dbPath, "duckdb")) {
      await duck.query(stmt);
    }
    expect(existsSync(dbPath)).toBe(true);
  });
});
