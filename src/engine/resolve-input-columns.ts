import { resolveExecutionOrder } from "./dag";
import { getNodeDefinition } from "./nodes";
import { compilePipelineToSql } from "./sql-compiler";
import type { GraphEdge, GraphNode } from "./types";

export interface DescribedColumn {
  column_name: string;
  column_type: string;
}

export type DescribeSqlFn = (sql: string) => Promise<DescribedColumn[]>;

export interface ResolveInputColumnsOptions {
  materialized?: Map<string, string>;
  schemaCache?: Map<string, DescribedColumn[]>;
}

/**
 * Определяет имена входных колонок для всех нод в цепочке, которым это нужно (needsInputColumns).
 * Результаты DESCRIBE кэшируются по паре (nodeId, outputHandle) в рамках вызова или переданного schemaCache.
 */
export async function resolveInputColumns(
  nodes: GraphNode[],
  edges: GraphEdge[],
  targetId: string,
  describeSql: DescribeSqlFn,
  options?: ResolveInputColumnsOptions,
): Promise<Map<string, Record<string, string[]>>> {
  const ordered = resolveExecutionOrder(nodes, edges, targetId);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const result = new Map<string, Record<string, string[]>>();
  const cache = options?.schemaCache ?? new Map<string, DescribedColumn[]>();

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

      const cacheKey = `${parent.id}:${sourceHandle}`;
      let schema = cache.get(cacheKey);
      if (!schema) {
        const { sql } = compilePipelineToSql(nodes, edges, parent.id, {
          outputHandle: sourceHandle,
          inputColumns: result,
          materialized: options?.materialized,
        });
        schema = await describeSql(`DESCRIBE ${sql}`);
        cache.set(cacheKey, schema);
      }

      handleCols[targetHandle] = schema.map((c) => c.column_name);
    }

    result.set(node.id, handleCols);
  }

  return result;
}
