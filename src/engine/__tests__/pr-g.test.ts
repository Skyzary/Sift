import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  normalizeJsValue,
  PipelineService,
} from "@/services/pipeline-service";
import { compilePipelineToSql } from "../sql-compiler";
import type { GraphEdge, GraphNode } from "../types";
import { TestDuck } from "./duck";

describe("PR G: healthCheck & customJs materialization", () => {
  let duck: TestDuck;
  let recordsCsv: string;
  let tmpDir: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    tmpDir = mkdtempSync(join(tmpdir(), "sift-prg-"));
    recordsCsv = duck.writeCsv(
      "records.csv",
      [
        "id,email,age,status",
        "1,alice@example.com,30,paid",
        "2,invalid-email,15,paid",
        "3,bob@example.com,200,unknown",
        "4,,25,pending",
      ].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("healthCheck splits valid and quarantine rows with reasons", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "records", fileName: recordsCsv } },
      {
        id: "hc",
        data: {
          kind: "healthCheck",
          label: "Health",
          rules: [
            {
              id: "r1",
              column: "email",
              rule: "not_null",
              pattern: "",
              min: "",
              max: "",
              values: "",
            },
            {
              id: "r2",
              column: "email",
              rule: "regex",
              pattern: "^[^@]+@[^@]+\\.[^@]+$",
              min: "",
              max: "",
              values: "",
            },
            {
              id: "r3",
              column: "age",
              rule: "range",
              pattern: "",
              min: "18",
              max: "120",
              values: "",
            },
            {
              id: "r4",
              column: "status",
              rule: "one_of",
              pattern: "",
              min: "",
              max: "",
              values: "paid,pending",
            },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "hc" }];

    const validRows = await duck.runPipeline<{ id: number }>(
      nodes,
      edges,
      "hc",
      "valid",
    );
    expect(validRows.map((r) => Number(r.id))).toEqual([1]);

    const quarantineRows = await duck.runPipeline<{
      id: number;
      quarantine_reason: string;
    }>(nodes, edges, "hc", "quarantine");
    expect(quarantineRows.map((r) => Number(r.id))).toEqual([2, 3, 4]);
    expect(quarantineRows[0].quarantine_reason).toContain("email: regex");
    expect(quarantineRows[0].quarantine_reason).toContain("age: range");
    expect(quarantineRows[1].quarantine_reason).toContain("status: one_of");
    expect(quarantineRows[2].quarantine_reason).toContain("email: not_null");
  });

  it("PipelineService materializes customJs with mocked runner", async () => {
    const virtualFiles = new Map<string, string>();
    const adapter = {
      query: async <T = Record<string, unknown>>(sql: string): Promise<T[]> => {
        let rewritten = sql;
        for (const [name, path] of virtualFiles.entries()) {
          rewritten = rewritten.replaceAll(`'${name}'`, `'${path}'`);
        }
        return duck.query<T>(rewritten);
      },
      registerFileText: async (name: string, text: string): Promise<void> => {
        const path = join(tmpDir, name);
        writeFileSync(path, text, "utf8");
        virtualFiles.set(name, path);
      },
    };

    const service = new PipelineService(adapter, async (_code, rows) =>
      rows
        .filter((r) => Number(r.age) >= 25)
        .map((r) => ({ ...r, doubled_age: Number(r.age) * 2 })),
    );

    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "records", fileName: recordsCsv } },
      {
        id: "js",
        data: { kind: "customJs", label: "JS", code: "// mocked" },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "js" }];

    const preview = await service.getNodePreview<{
      id: number;
      doubled_age: number;
    }>(nodes, edges, "js");

    expect(preview.rows.map((r) => Number(r.id))).toEqual([1, 3, 4]);
    expect(preview.rows.map((r) => Number(r.doubled_age))).toEqual([
      60, 400, 50,
    ]);
  });

  it("normalizeJsValue handles BigInt, Date, and Uint8Array", () => {
    const big = 9007199254740993n;
    const date = new Date("2026-01-02T03:04:05.000Z");
    const bytes = new Uint8Array([1, 2, 3]);
    expect(
      normalizeJsValue({
        safe: 42n,
        big,
        date,
        bytes,
      }),
    ).toEqual({
      safe: 42,
      big: "9007199254740993",
      date: "2026-01-02T03:04:05.000Z",
      bytes: [1, 2, 3],
    });
  });

  it("customJs -> customJs chain invalidates downstream cache when upstream code changes", async () => {
    const virtualFiles = new Map<string, string>();
    const dropped: string[] = [];
    const adapter = {
      query: async <T = Record<string, unknown>>(sql: string): Promise<T[]> => {
        let rewritten = sql;
        for (const [name, path] of virtualFiles.entries()) {
          rewritten = rewritten.replaceAll(`'${name}'`, `'${path}'`);
        }
        return duck.query<T>(rewritten);
      },
      registerFileText: async (name: string, text: string): Promise<void> => {
        const path = join(tmpDir, name);
        writeFileSync(path, text, "utf8");
        virtualFiles.set(name, path);
      },
      dropFile: async (name: string): Promise<void> => {
        dropped.push(name);
        virtualFiles.delete(name);
      },
    };

    const service = new PipelineService(adapter, async (code, rows) => {
      if (code === "v1") {
        return rows.filter((r) => Number(r.id) <= 2);
      }
      if (code === "v2") {
        return rows.filter((r) => Number(r.id) >= 3);
      }
      return rows.map((r) => ({ id: r.id, tag: "downstream" }));
    });

    const edges: GraphEdge[] = [
      { source: "src", target: "js1" },
      { source: "js1", target: "js2" },
    ];
    const makeNodes = (js1Code: string): GraphNode[] => [
      { id: "src", data: { kind: "source", label: "records", fileName: recordsCsv } },
      { id: "js1", data: { kind: "customJs", label: "JS1", code: js1Code } },
      { id: "js2", data: { kind: "customJs", label: "JS2", code: "down" } },
    ];

    const p1 = await service.getNodePreview<{ id: number }>(
      makeNodes("v1"),
      edges,
      "js2",
    );
    expect(p1.rows.map((r) => Number(r.id))).toEqual([1, 2]);

    const p2 = await service.getNodePreview<{ id: number }>(
      makeNodes("v2"),
      edges,
      "js2",
    );
    expect(p2.rows.map((r) => Number(r.id))).toEqual([3, 4]);
    expect(dropped.length).toBeGreaterThanOrEqual(2);
  });

  it("deduplicates concurrent customJs materialization calls", async () => {
    const virtualFiles = new Map<string, string>();
    const adapter = {
      query: async <T = Record<string, unknown>>(sql: string): Promise<T[]> => {
        let rewritten = sql;
        for (const [name, path] of virtualFiles.entries()) {
          rewritten = rewritten.replaceAll(`'${name}'`, `'${path}'`);
        }
        return duck.query<T>(rewritten);
      },
      registerFileText: async (name: string, text: string): Promise<void> => {
        const path = join(tmpDir, name);
        writeFileSync(path, text, "utf8");
        virtualFiles.set(name, path);
      },
    };

    let calls = 0;
    const service = new PipelineService(adapter, async (_code, rows) => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return rows.map((r) => ({ id: BigInt(Number(r.id)) }));
    });

    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "records", fileName: recordsCsv } },
      { id: "js", data: { kind: "customJs", label: "JS", code: "same" } },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "js" }];

    const [a, b] = await Promise.all([
      service.getNodePreview<{ id: number }>(nodes, edges, "js"),
      service.getNodePreview<{ id: number }>(nodes, edges, "js"),
    ]);
    expect(calls).toBe(1);
    expect(a.rows.length).toBe(4);
    expect(b.rows.length).toBe(4);
  });

  it("handles empty [] result, rejects [{}], and requires materialization in compilePipelineToSql", async () => {
    const virtualFiles = new Map<string, string>();
    const adapter = {
      query: async <T = Record<string, unknown>>(sql: string): Promise<T[]> => {
        let rewritten = sql;
        for (const [name, path] of virtualFiles.entries()) {
          rewritten = rewritten.replaceAll(`'${name}'`, `'${path}'`);
        }
        return duck.query<T>(rewritten);
      },
      registerFileText: async (name: string, text: string): Promise<void> => {
        const path = join(tmpDir, name);
        writeFileSync(path, text, "utf8");
        virtualFiles.set(name, path);
      },
    };

    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "records", fileName: recordsCsv } },
      { id: "js", data: { kind: "customJs", label: "JS", code: "empty" } },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "js" }];

    expect(() => compilePipelineToSql(nodes, edges, "js")).toThrow(
      /материализации/i,
    );

    const emptyService = new PipelineService(adapter, async () => []);
    const emptyPreview = await emptyService.getNodePreview(nodes, edges, "js");
    expect(emptyPreview.rows).toEqual([]);

    const emptyObjService = new PipelineService(adapter, async () => [{}]);
    await expect(
      emptyObjService.getNodePreview(nodes, edges, "js"),
    ).rejects.toThrow(/пустые объекты/i);
  });

  it("healthCheck handles empty rules, unique with NULLs, non-finite range, and chained quarantine_reason", async () => {
    const dupCsv = duck.writeCsv(
      "dups.csv",
      ["id,code", "1,A", "2,A", "3,B", "4,", "5,"].join("\n"),
    );

    // Empty rules: all valid
    const emptyNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "dups", fileName: dupCsv } },
      { id: "hc", data: { kind: "healthCheck", label: "HC", rules: [] } },
    ];
    const emptyValid = await duck.runPipeline<{ id: number }>(
      emptyNodes,
      [{ source: "src", target: "hc" }],
      "hc",
      "valid",
    );
    expect(emptyValid.length).toBe(5);

    // Unique rule: NULLs pass unique, duplicate non-nulls fail
    const uniqueNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "dups", fileName: dupCsv } },
      {
        id: "hc",
        data: {
          kind: "healthCheck",
          label: "HC",
          rules: [
            {
              id: "u1",
              column: " code ",
              rule: "unique",
              pattern: "",
              min: "",
              max: "",
              values: "",
            },
          ],
        },
      },
    ];
    const uniqueValid = await duck.runPipeline<{ id: number }>(
      uniqueNodes,
      [{ source: "src", target: "hc" }],
      "hc",
      "valid",
    );
    expect(uniqueValid.map((r) => Number(r.id)).sort()).toEqual([3, 4, 5]);

    // Non-finite range rejected
    const badRangeNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "dups", fileName: dupCsv } },
      {
        id: "hc",
        data: {
          kind: "healthCheck",
          label: "HC",
          rules: [
            {
              id: "r1",
              column: "id",
              rule: "range",
              pattern: "",
              min: "Infinity",
              max: "",
              values: "",
            },
          ],
        },
      },
    ];
    expect(() =>
      compilePipelineToSql(badRangeNodes, [{ source: "src", target: "hc" }], "hc"),
    ).toThrow(/некорректное значение min/i);

    // Chained healthCheck from quarantine does not leak quarantine_reason_1
    const chainedNodes: GraphNode[] = [
      ...uniqueNodes,
      {
        id: "hc2",
        data: {
          kind: "healthCheck",
          label: "HC2",
          rules: [
            {
              id: "c1",
              column: "id",
              rule: "range",
              pattern: "",
              min: "2",
              max: "10",
              values: "",
            },
          ],
        },
      },
    ];
    const chainedEdges: GraphEdge[] = [
      { source: "src", target: "hc" },
      { source: "hc", target: "hc2", sourceHandle: "quarantine" },
    ];
    const hc2Valid = await duck.runPipeline<Record<string, unknown>>(
      chainedNodes,
      chainedEdges,
      "hc2",
      "valid",
    );
    expect(hc2Valid.length).toBe(1);
    expect(Object.keys(hc2Valid[0])).not.toContain("quarantine_reason");
    expect(Object.keys(hc2Valid[0])).not.toContain("quarantine_reason_1");
  });
});
