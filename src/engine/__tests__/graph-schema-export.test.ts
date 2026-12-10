import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  buildExportStatements,
  ExportService,
} from "@/services/export-service";
import { ProjectService } from "@/services/project-service";
import type { StoredGraphRecord } from "@/storage/project-db";
import { startAutosave } from "@/store/persistence";
import {
  createPipelineStore,
  type PipelineDataSetService,
  type PipelineExportService,
  type PipelinePreviewService,
  type PipelineProjectService,
} from "@/store/use-pipeline-store";
import {
  SerializedGraphSchema,
  serializeGraph,
} from "../graph-schema";
import { compilePipelineToSql } from "../sql-compiler";
import type { GraphEdge, GraphNode } from "../types";
import { TestDuck } from "./duck";

describe("graph-schema, export, persistence & store", () => {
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

  it("serializes and strictly validates graph with zod", () => {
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

    // Wrong version
    expect(
      SerializedGraphSchema.safeParse({ version: 2, nodes: [], edges: [] })
        .success,
    ).toBe(false);

    // Missing data.kind
    expect(
      SerializedGraphSchema.safeParse({
        version: 1,
        nodes: [
          {
            id: "n1",
            type: "source",
            position: { x: 0, y: 0 },
            data: { label: "items.csv", fileName: "items.csv" },
          },
        ],
        edges: [],
      }).success,
    ).toBe(false);

    // Mismatched type vs data.kind
    expect(
      SerializedGraphSchema.safeParse({
        version: 1,
        nodes: [
          {
            id: "n1",
            type: "filter",
            position: { x: 0, y: 0 },
            data: { kind: "source", label: "items.csv", fileName: "items.csv" },
          },
        ],
        edges: [],
      }).success,
    ).toBe(false);

    // Missing required fields for filter node
    expect(
      SerializedGraphSchema.safeParse({
        version: 1,
        nodes: [
          {
            id: "n2",
            type: "filter",
            position: { x: 0, y: 0 },
            data: { kind: "filter", label: "Filter" },
          },
        ],
        edges: [],
      }).success,
    ).toBe(false);
  });

  it("exports CSV, Parquet, JSON, and .duckdb (including CTE queries) via DuckDB SQL", async () => {
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "items.csv", fileName: sampleCsv },
      },
      {
        id: "flt",
        data: {
          kind: "filter",
          label: "Filter",
          combinator: "AND",
          conditions: [
            { id: "c1", column: "price", operator: ">", value: "10" },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "src", target: "flt", sourceHandle: "out", targetHandle: "in" },
    ];
    const { sql } = compilePipelineToSql(nodes, edges, "flt");
    expect(sql).toMatch(/^WITH\b/);

    const csvPath = join(exportDir, "out.csv");
    for (const stmt of buildExportStatements(sql, csvPath, "csv")) {
      await duck.query(stmt);
    }
    expect(readFileSync(csvPath, "utf8")).toContain("Alpha");

    const pqPath = join(exportDir, "out.parquet");
    for (const stmt of buildExportStatements(sql, pqPath, "parquet")) {
      await duck.query(stmt);
    }
    expect(existsSync(pqPath)).toBe(true);
    const pqRows = await duck.query<{ name: string }>(
      `SELECT * FROM read_parquet('${pqPath.replace(/'/g, "''")}')`,
    );
    expect(pqRows.map((r) => r.name)).toEqual(["Alpha", "Beta"]);

    const jsonPath = join(exportDir, "out.json");
    for (const stmt of buildExportStatements(sql, jsonPath, "json")) {
      await duck.query(stmt);
    }
    const parsedJson = JSON.parse(readFileSync(jsonPath, "utf8")) as {
      name: string;
    }[];
    expect(parsedJson.map((r) => r.name)).toEqual(["Alpha", "Beta"]);

    const dbPath = join(exportDir, "out.duckdb");
    for (const stmt of buildExportStatements(sql, dbPath, "duckdb", "exp_1")) {
      await duck.query(stmt);
    }
    expect(existsSync(dbPath)).toBe(true);
    await duck.query(`ATTACH '${dbPath.replace(/'/g, "''")}' AS verify_db`);
    try {
      const dbRows = await duck.query<{ name: string }>(
        "SELECT name FROM verify_db.result ORDER BY id",
      );
      expect(dbRows.map((r) => r.name)).toEqual(["Alpha", "Beta"]);
    } finally {
      await duck.query("DETACH verify_db");
    }
  });

  it("ExportService detaches and drops temp file even when CREATE TABLE fails", async () => {
    const executedSql: string[] = [];
    const droppedFiles: string[] = [];
    const mockDuck = {
      query: vi.fn(async (sql: string) => {
        executedSql.push(sql);
        if (sql.startsWith("CREATE TABLE")) {
          throw new Error("duplicate column name");
        }
        return [];
      }),
      copyFileToBuffer: vi.fn(async () => new Uint8Array([1, 2, 3])),
      dropFile: vi.fn(async (name: string) => {
        droppedFiles.push(name);
      }),
    };
    const mockPipeline = {
      materializeForTarget: vi.fn(async () => new Map()),
      resolveInputColumns: vi.fn(async () => new Map()),
    };

    const service = new ExportService(mockDuck, mockPipeline);
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "a.csv", fileName: "a.csv" },
      },
    ];

    await expect(
      service.exportNode(nodes, [], "src", "duckdb"),
    ).rejects.toThrow("duplicate column name");

    expect(executedSql[0]).toMatch(/^ATTACH /);
    expect(executedSql[1]).toMatch(/^CREATE TABLE /);
    expect(executedSql[2]).toMatch(/^DETACH /);
    expect(droppedFiles).toHaveLength(1);
  });

  it("ProjectService saves, loads, warns on invalid stored graph, and validates JSON", async () => {
    const records = new Map<string, StoredGraphRecord>();
    const fakeDb = {
      graphs: {
        put: vi.fn(async (rec: StoredGraphRecord) => {
          records.set(rec.id, rec);
          return rec.id;
        }),
        get: vi.fn(async (id: string) => records.get(id)),
      },
    } as unknown as ConstructorParameters<typeof ProjectService>[0];

    const service = new ProjectService(fakeDb);
    await service.saveGraph(
      [
        {
          id: "n1",
          type: "source",
          position: { x: 1, y: 2 },
          data: { kind: "source", label: "a.csv", fileName: "a.csv" },
        },
      ],
      [],
    );

    const loaded = await service.loadGraph();
    expect(loaded?.nodes).toHaveLength(1);

    // Corrupt stored record -> warns and returns null
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    records.set("current", {
      id: "current",
      graph: { version: 99, nodes: [], edges: [] } as never,
      updatedAt: Date.now(),
    });
    expect(await service.loadGraph()).toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();

    expect(() => service.parseProjectJson("{not json")).toThrow(
      "Некорректный JSON-файл проекта",
    );
    expect(() =>
      service.parseProjectJson(JSON.stringify({ version: 2, nodes: [] })),
    ).toThrow("Формат файла проекта не соответствует схеме Sift v1");
  });

  it("startAutosave debounces, ignores non-graph changes, handles errors, and unsubscribes", async () => {
    vi.useFakeTimers();
    try {
      const store = createPipelineStore(
        {} as PipelineDataSetService,
        {} as PipelinePreviewService,
        {} as PipelineProjectService,
        {} as PipelineExportService,
      );
      const saveGraph = vi.fn(async () => {});
      const stop = startAutosave(store, { saveGraph }, 100);

      // Update nodes twice quickly -> debounced into 1 save
      store.setState({
        nodes: [
          {
            id: "n1",
            type: "source",
            position: { x: 0, y: 0 },
            data: { kind: "source", label: "a.csv", fileName: "a.csv" },
          },
        ],
      });
      store.setState({
        nodes: [
          {
            id: "n1",
            type: "source",
            position: { x: 10, y: 0 },
            data: { kind: "source", label: "a.csv", fileName: "a.csv" },
          },
        ],
      });

      await vi.advanceTimersByTimeAsync(100);
      expect(saveGraph).toHaveBeenCalledTimes(1);

      // Selection-only change should not trigger save
      store.setState({
        nodes: [
          {
            id: "n1",
            type: "source",
            position: { x: 10, y: 0 },
            selected: true,
            data: { kind: "source", label: "a.csv", fileName: "a.csv" },
          },
        ],
      });
      await vi.advanceTimersByTimeAsync(150);
      expect(saveGraph).toHaveBeenCalledTimes(1);

      // Error in saveGraph is captured in store.error
      saveGraph.mockRejectedValueOnce(new Error("QuotaExceededError"));
      store.setState({
        nodes: [
          {
            id: "n1",
            type: "source",
            position: { x: 20, y: 0 },
            data: { kind: "source", label: "a.csv", fileName: "a.csv" },
          },
        ],
      });
      await vi.advanceTimersByTimeAsync(100);
      expect(store.getState().error).toBe("QuotaExceededError");

      stop();
      store.setState({ nodes: [] });
      await vi.advanceTimersByTimeAsync(150);
      expect(saveGraph).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("store restoreProject deduplicates concurrent calls and importProjectFile validates source files", async () => {
    const restoreAll = vi.fn(async () => ["a.csv"]);
    const loadGraph = vi.fn(async () => null);
    const projectService = new ProjectService({
      graphs: {
        put: vi.fn(),
        get: vi.fn(),
      },
    } as unknown as ConstructorParameters<typeof ProjectService>[0]);

    const store = createPipelineStore(
      {
        importFile: vi.fn(),
        restoreAll,
        removeFile: vi.fn(),
        listFiles: vi.fn(async () => []),
        getSchema: vi.fn(async () => []),
        getPreview: vi.fn(async () => []),
      },
      {
        getNodePreview: vi.fn(async () => ({
          sql: "SELECT 1",
          schema: [],
          rows: [],
        })),
        getInputSchemas: vi.fn(async () => ({})),
      },
      {
        loadGraph,
        exportProjectJson: (n, e) => projectService.exportProjectJson(n, e),
        parseProjectJson: (t) => projectService.parseProjectJson(t),
        clearProject: vi.fn(async () => {}),
      },
      { exportNode: vi.fn() },
    );

    // Concurrent restoreProject calls are deduplicated
    const [ok1, ok2] = await Promise.all([
      store.getState().restoreProject(),
      store.getState().restoreProject(),
    ]);
    expect(ok1).toBe(true);
    expect(ok2).toBe(true);
    expect(restoreAll).toHaveBeenCalledTimes(1);

    // Importing project with missing source file reports error without crashing
    const missingSourceJson = JSON.stringify({
      version: 1,
      nodes: [
        {
          id: "src-missing",
          type: "source",
          position: { x: 0, y: 0 },
          data: { kind: "source", label: "missing.csv", fileName: "missing.csv" },
        },
      ],
      edges: [],
    });
    await store.getState().importProjectFile(missingSourceJson);
    expect(store.getState().error).toContain("missing.csv");

    // Importing empty graph when no OPFS files exist resets isLoadingPreview
    restoreAll.mockResolvedValueOnce([]);
    store.setState({ isLoadingPreview: true });
    await store
      .getState()
      .importProjectFile(JSON.stringify({ version: 1, nodes: [], edges: [] }));
    expect(store.getState().isLoadingPreview).toBe(false);
    expect(store.getState().nodes).toHaveLength(0);
  });
});
