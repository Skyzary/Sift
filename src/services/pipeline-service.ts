import DuckDBWorker from "@/engine/duckdb-worker";
import { getNodeDefinition } from "@/engine/nodes";
import { resolveInputColumns as resolvePipelineInputColumns } from "@/engine/resolve-input-columns";
import { compilePipelineToSql } from "@/engine/sql-compiler";
import type { GraphEdge, GraphNode } from "@/engine/types";
import type { ColumnSchema } from "./dataset-service";

export interface NodePreviewResult<T = Record<string, unknown>> {
  sql: string;
  schema: ColumnSchema[];
  rows: T[];
}

export class PipelineQueryError extends Error {
  readonly sql: string;

  constructor(message: string, sql: string) {
    super(message);
    this.name = "PipelineQueryError";
    this.sql = sql;
  }
}

export class PipelineService {
  private readonly duckDB: DuckDBWorker;

  constructor(duckDB: DuckDBWorker) {
    this.duckDB = duckDB;
  }

  /**
   * Определяет имена входных колонок для всех нод в цепочке, которым это нужно (needsInputColumns).
   */
  async resolveInputColumns(
    nodes: GraphNode[],
    edges: GraphEdge[],
    targetId: string,
    materialized?: Map<string, string>,
    schemaCache?: Map<string, ColumnSchema[]>,
  ): Promise<Map<string, Record<string, string[]>>> {
    return resolvePipelineInputColumns(
      nodes,
      edges,
      targetId,
      (describeSql) => this.duckDB.query<ColumnSchema>(describeSql),
      { materialized, schemaCache },
    );
  }

  /**
   * Компилирует пайплайн до targetNodeId и возвращает SQL, схему колонок и срез строк.
   */
  async getNodePreview<T = Record<string, unknown>>(
    nodes: GraphNode[],
    edges: GraphEdge[],
    targetNodeId: string,
    limit = 500,
    outputHandle?: string,
    schemaCache?: Map<string, ColumnSchema[]>,
  ): Promise<NodePreviewResult<T>> {
    const cache = schemaCache ?? new Map<string, ColumnSchema[]>();
    const inputColumns = await this.resolveInputColumns(
      nodes,
      edges,
      targetNodeId,
      undefined,
      cache,
    );
    const { sql } = compilePipelineToSql(nodes, edges, targetNodeId, {
      outputHandle,
      inputColumns,
    });
    const safeLimit = Number.isFinite(limit)
      ? Math.max(0, Math.floor(limit))
      : 500;

    try {
      const [schema, rows] = await Promise.all([
        this.duckDB.query<ColumnSchema>(`DESCRIBE ${sql}`),
        this.duckDB.query<T>(`${sql} LIMIT ${safeLimit}`),
      ]);
      return { sql, schema, rows };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new PipelineQueryError(message, sql);
    }
  }

  /**
   * Возвращает схемы всех подключённых входов выбранной ноды.
   * Ошибки на отдельных входах возвращают пустой список колонок.
   */
  async getInputSchemas(
    nodes: GraphNode[],
    edges: GraphEdge[],
    nodeId: string,
    schemaCache?: Map<string, ColumnSchema[]>,
  ): Promise<Record<string, ColumnSchema[]>> {
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const node = nodeMap.get(nodeId);
    if (!node) {
      return {};
    }

    const def = getNodeDefinition(node.data.kind);
    const cache = schemaCache ?? new Map<string, ColumnSchema[]>();

    // Deduplicate incoming edges per targetHandle to avoid racing writes
    const edgeByHandle = new Map<string, GraphEdge>();
    for (const edge of edges) {
      if (edge.target !== nodeId) {
        continue;
      }
      const targetHandle = edge.targetHandle ?? def.inputs[0] ?? "in";
      if (!edgeByHandle.has(targetHandle)) {
        edgeByHandle.set(targetHandle, edge);
      }
    }

    const entries = await Promise.all(
      Array.from(edgeByHandle.entries()).map(
        async ([targetHandle, edge]): Promise<[string, ColumnSchema[]]> => {
          const parent = nodeMap.get(edge.source);
          if (!parent) {
            return [targetHandle, []];
          }

          const parentDef = getNodeDefinition(parent.data.kind);
          const sourceHandle =
            edge.sourceHandle ?? parentDef.outputs[0] ?? "out";
          const cacheKey = `${parent.id}:${sourceHandle}`;

          const cached = cache.get(cacheKey);
          if (cached) {
            return [targetHandle, cached];
          }

          try {
            const inputColumns = await this.resolveInputColumns(
              nodes,
              edges,
              parent.id,
              undefined,
              cache,
            );
            const { sql } = compilePipelineToSql(nodes, edges, parent.id, {
              outputHandle: sourceHandle,
              inputColumns,
            });
            const schema = await this.duckDB.query<ColumnSchema>(
              `DESCRIBE ${sql}`,
            );
            cache.set(cacheKey, schema);
            return [targetHandle, schema];
          } catch {
            return [targetHandle, []];
          }
        },
      ),
    );

    return Object.fromEntries(entries);
  }
}
