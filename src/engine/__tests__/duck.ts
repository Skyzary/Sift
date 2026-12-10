import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import {
  resolveInputColumns,
  type DescribedColumn,
} from "../resolve-input-columns";
import { compilePipelineToSql, type CompileOptions } from "../sql-compiler";
import type { GraphEdge, GraphNode } from "../types";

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
    const inputColumns = await resolveInputColumns(
      nodes,
      edges,
      targetNodeId,
      (describeSql) => this.query<DescribedColumn>(describeSql),
    );
    const opts: CompileOptions = { outputHandle, inputColumns };
    const { sql } = compilePipelineToSql(nodes, edges, targetNodeId, opts);
    return this.query<T>(sql);
  }

  close(): void {
    this.conn.closeSync();
    this.instance.closeSync();
    rmSync(this.tempDir, { recursive: true, force: true });
  }
}
