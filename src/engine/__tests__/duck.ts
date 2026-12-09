import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { compilePipelineToSql, type CompileOptions } from "../sql-compiler";
import { getNodeDefinition } from "../nodes";
import type { GraphEdge, GraphNode } from "../types";
import { resolveExecutionOrder } from "../dag";

export class TestDuck {
  private instance: DuckDBInstance;
  private conn: DuckDBConnection;
  private tempDir: string;

  private constructor(
    instance: DuckDBInstance,
    conn: DuckDBConnection,
    tempDir: string,
  ) {
    this.instance = instance;
    this.conn = conn;
    this.tempDir = tempDir;
  }

  static async create(): Promise<TestDuck> {
    const instance = await DuckDBInstance.create(":memory:");
    const conn = await instance.connect();
    const tempDir = mkdtempSync(join(tmpdir(), "sift-test-"));
    return new TestDuck(instance, conn, tempDir);
  }

  writeCsv(fileName: string, content: string): string {
    const filePath = join(this.tempDir, fileName);
    writeFileSync(filePath, content, "utf8");
    return filePath;
  }

  async query<T = Record<string, unknown>>(sql: string): Promise<T[]> {
    const reader = await this.conn.runAndReadAll(sql);
    return reader.getRowObjectsJS() as T[];
  }

  async runPipeline<T = Record<string, unknown>>(
    nodes: GraphNode[],
    edges: GraphEdge[],
    targetNodeId: string,
    outputHandle?: string,
  ): Promise<T[]> {
    const inputColumns = await this.resolveInputColumns(
      nodes,
      edges,
      targetNodeId,
    );
    const opts: CompileOptions = { outputHandle, inputColumns };
    const { sql } = compilePipelineToSql(nodes, edges, targetNodeId, opts);
    return this.query<T>(sql);
  }

  private async resolveInputColumns(
    nodes: GraphNode[],
    edges: GraphEdge[],
    targetId: string,
  ): Promise<Map<string, Record<string, string[]>>> {
    const ordered = resolveExecutionOrder(nodes, edges, targetId);
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const result = new Map<string, Record<string, string[]>>();

    for (const node of ordered) {
      const def = getNodeDefinition(node.data.kind);
      if (!def.needsInputColumns) {
        continue;
      }

      const incoming = edges.filter((e) => e.target === node.id);
      const handleCols: Record<string, string[]> = {};

      for (const edge of incoming) {
        const parent = nodeMap.get(edge.source);
        if (!parent) {
          continue;
        }
        const parentDef = getNodeDefinition(parent.data.kind);
        const targetHandle = edge.targetHandle ?? def.inputs[0] ?? "in";
        const sourceHandle =
          edge.sourceHandle ?? parentDef.outputs[0] ?? "out";

        const { sql } = compilePipelineToSql(nodes, edges, parent.id, {
          outputHandle: sourceHandle,
          inputColumns: result,
        });
        const schema = await this.query<{ column_name: string }>(
          `DESCRIBE ${sql}`,
        );
        handleCols[targetHandle] = schema.map((c) => c.column_name);
      }

      result.set(node.id, handleCols);
    }

    return result;
  }

  close(): void {
    this.conn.closeSync();
    this.instance.closeSync();
    rmSync(this.tempDir, { recursive: true, force: true });
  }
}
