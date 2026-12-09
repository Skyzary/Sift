import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PipelineService } from "@/services/pipeline-service";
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
});
