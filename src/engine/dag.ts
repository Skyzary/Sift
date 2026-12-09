import type { GraphEdge, GraphNode } from "./types";

/**
 * Возвращает упорядоченную цепочку предков для targetNodeId (включая саму ноду)
 * в топологическом порядке (от источников к целевой ноде).
 * Выбрасывает ошибку при обнаружении цикла.
 */
export function resolveExecutionOrder(
  nodes: GraphNode[],
  edges: GraphEdge[],
  targetNodeId: string,
): GraphNode[] {
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  if (!nodeMap.has(targetNodeId)) {
    throw new Error(`Нода "${targetNodeId}" не найдена в графе`);
  }

  // Строим карту входящих связей: target -> source[]
  const parentsMap = new Map<string, string[]>();
  for (const edge of edges) {
    const parents = parentsMap.get(edge.target) ?? [];
    parents.push(edge.source);
    parentsMap.set(edge.target, parents);
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: GraphNode[] = [];

  const dfs = (nodeId: string) => {
    if (visiting.has(nodeId)) {
      throw new Error(`Обнаружен цикл в пайплайне на ноде "${nodeId}"`);
    }
    if (visited.has(nodeId)) {
      return;
    }

    visiting.add(nodeId);

    const parents = parentsMap.get(nodeId) ?? [];
    for (const parentId of parents) {
      if (nodeMap.has(parentId)) {
        dfs(parentId);
      }
    }

    visiting.delete(nodeId);
    visited.add(nodeId);

    const node = nodeMap.get(nodeId);
    if (node) {
      ordered.push(node);
    }
  };

  dfs(targetNodeId);
  return ordered;
}
