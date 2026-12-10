import DuckDBWorker from "@/engine/duckdb-worker";
import { compilePipelineToSql } from "@/engine/sql-compiler";
import type { GraphEdge, GraphNode } from "@/engine/types";
import type { ColumnSchema } from "./dataset-service";

export interface NodePreviewResult<T = Record<string, unknown>> {
  sql: string;
  schema: ColumnSchema[];
  rows: T[];
}

export class PipelineService {
  private readonly duckDB: DuckDBWorker;

  constructor(duckDB: DuckDBWorker) {
    this.duckDB = duckDB;
  }

  /**
   * Компилирует пайплайн до targetNodeId и возвращает SQL, схему колонок и срез строк.
   */
  async getNodePreview<T = Record<string, unknown>>(
    nodes: GraphNode[],
    edges: GraphEdge[],
    targetNodeId: string,
    limit = 500,
    columnTypes?: ReadonlyMap<string, string>,
  ): Promise<NodePreviewResult<T>> {
    const { sql } = compilePipelineToSql(nodes, edges, targetNodeId, columnTypes);
    const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 500;

    const [schema, rows] = await Promise.all([
      this.duckDB.query<ColumnSchema>(`DESCRIBE ${sql}`),
      this.duckDB.query<T>(`${sql} LIMIT ${safeLimit}`),
    ]);

    return { sql, schema, rows };
  }
}
