import { resolveExecutionOrder } from "./dag";
import { compileNode, getNodeDefinition } from "./nodes";
import type { GraphEdge, GraphNode } from "./types";

export interface CompileOptions {
  outputHandle?: string;
  inputColumns?: Map<string, Record<string, string[]>>;
  materialized?: Map<string, string>;
}

export interface CompiledQuery {
  sql: string;
}

/**
 * Компилирует подграф до targetNodeId в единый DuckDB SQL-запрос с цепочкой CTE.
 */
export function compilePipelineToSql(
  nodes: GraphNode[],
  edges: GraphEdge[],
  targetNodeId: string,
  opts?: CompileOptions,
): CompiledQuery {
  const orderedNodes = resolveExecutionOrder(nodes, edges, targetNodeId);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const incomingEdgesMap = new Map<string, GraphEdge[]>();
  for (const edge of edges) {
    const list = incomingEdgesMap.get(edge.target) ?? [];
    list.push(edge);
    incomingEdgesMap.set(edge.target, list);
  }

  const outputsByNode = new Map<string, Record<string, string>>();
  const cteClauses: string[] = [];

  orderedNodes.forEach((node, index) => {
    const cteName = `step_${index}`;
    const def = getNodeDefinition(node.data.kind);
    const incoming = incomingEdgesMap.get(node.id) ?? [];

    const inputs: Record<string, string | undefined> = {};
    for (const edge of incoming) {
      const parentNode = nodeMap.get(edge.source);
      if (!parentNode) {
        continue;
      }
      const parentDef = getNodeDefinition(parentNode.data.kind);
      const parentOutputs = outputsByNode.get(edge.source);
      if (!parentOutputs) {
        continue;
      }
      const targetHandle = edge.targetHandle ?? def.inputs[0] ?? "in";
      const sourceHandle =
        edge.sourceHandle ?? parentDef.outputs[0] ?? "out";
      const parentCte = parentOutputs[sourceHandle];
      if (parentCte) {
        if (inputs[targetHandle]) {
          throw new Error(
            `Нода "${node.data.label}": ко входу "${targetHandle}" подключено несколько связей`,
          );
        }
        inputs[targetHandle] = parentCte;
      }
    }

    for (const requiredHandle of def.inputs) {
      if (!inputs[requiredHandle]) {
        throw new Error(
          `Нода "${node.data.label}": не подключён вход "${requiredHandle}"`,
        );
      }
    }

    const compiled = compileNode(node.data, {
      cteName,
      inputs,
      inputColumns: opts?.inputColumns?.get(node.id) ?? {},
      materializedFile: opts?.materialized?.get(node.id),
    });

    for (const cte of compiled.ctes) {
      cteClauses.push(`${cte.name} AS (${cte.sql})`);
    }
    outputsByNode.set(node.id, compiled.outputs);
  });

  const targetNode = nodeMap.get(targetNodeId);
  if (!targetNode) {
    throw new Error(`Нода "${targetNodeId}" не найдена в графе`);
  }

  const targetDef = getNodeDefinition(targetNode.data.kind);
  const targetOutputs = outputsByNode.get(targetNodeId);
  const chosenOutput = opts?.outputHandle ?? targetDef.outputs[0] ?? "out";
  const finalCte = targetOutputs?.[chosenOutput];

  if (!finalCte) {
    throw new Error(
      `Не удалось получить выход "${chosenOutput}" для ноды "${targetNode.data.label}"`,
    );
  }

  return {
    sql: `WITH\n  ${cteClauses.join(",\n  ")}\nSELECT * FROM ${finalCte}`,
  };
}
