import { resolveExecutionOrder } from "@/engine/dag";
import DuckDBWorker from "@/engine/duckdb-worker";
import { getNodeDefinition } from "@/engine/nodes";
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
   * Определяет имена входных колонок для всех нод в цепочке, которым это нужно (needsInputColumns).
   */
  async resolveInputColumns(
    nodes: GraphNode[],
    edges: GraphEdge[],
    targetId: string,
    materialized?: Map<string, string>,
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
          materialized,
        });
        const schema = await this.duckDB.query<ColumnSchema>(
          `DESCRIBE ${sql}`,
        );
        handleCols[targetHandle] = schema.map((c) => c.column_name);
      }

      result.set(node.id, handleCols);
    }

    return result;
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
  ): Promise<NodePreviewResult<T>> {
    const inputColumns = await this.resolveInputColumns(
      nodes,
      edges,
      targetNodeId,
    );
    const { sql } = compilePipelineToSql(nodes, edges, targetNodeId, {
      outputHandle,
      inputColumns,
    });
    const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 500;

    const [schema, rows] = await Promise.all([
      this.duckDB.query<ColumnSchema>(`DESCRIBE ${sql}`),
      this.duckDB.query<T>(`${sql} LIMIT ${safeLimit}`),
    ]);

    return { sql, schema, rows };
  }

  /**
   * Возвращает схемы всех подключённых входов выбранной ноды.
   * Ошибки на отдельных входах возвращают пустой список колонок.
   */
  async getInputSchemas(
    nodes: GraphNode[],
    edges: GraphEdge[],
    nodeId: string,
  ): Promise<Record<string, ColumnSchema[]>> {
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const node = nodeMap.get(nodeId);
    if (!node) {
      return {};
    }

    const def = getNodeDefinition(node.data.kind);
    const incoming = edges.filter((e) => e.target === nodeId);
    const schemas: Record<string, ColumnSchema[]> = {};

    await Promise.all(
      incoming.map(async (edge) => {
        const targetHandle = edge.targetHandle ?? def.inputs[0] ?? "in";
        const parent = nodeMap.get(edge.source);
        if (!parent) {
          schemas[targetHandle] = [];
          return;
        }

        const parentDef = getNodeDefinition(parent.data.kind);
        const sourceHandle =
          edge.sourceHandle ?? parentDef.outputs[0] ?? "out";

        try {
          const inputColumns = await this.resolveInputColumns(
            nodes,
            edges,
            parent.id,
          );
          const { sql } = compilePipelineToSql(nodes, edges, parent.id, {
            outputHandle: sourceHandle,
            inputColumns,
          });
          schemas[targetHandle] = await this.duckDB.query<ColumnSchema>(
            `DESCRIBE ${sql}`,
          );
        } catch {
          schemas[targetHandle] = [];
        }
      }),
    );

    return schemas;
  }
}
