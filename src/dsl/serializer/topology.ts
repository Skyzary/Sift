import { resolveExecutionOrder } from "@/engine/dag";
import { getNodeDefinition } from "@/engine/nodes";
import type { GraphEdge, GraphNode } from "@/engine/types";
import { formatNodeRef } from "./formatters";

export function getTopologicalOrder(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): GraphNode[] {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const validEdges = edges.filter(
    (e) => nodeIds.has(e.source) && nodeIds.has(e.target),
  );
  const outDegree = new Map<string, number>();
  for (const n of nodes) {
    outDegree.set(n.id, 0);
  }
  for (const e of validEdges) {
    outDegree.set(e.source, (outDegree.get(e.source) ?? 0) + 1);
  }

  const sinks = nodes.filter((n) => (outDegree.get(n.id) ?? 0) === 0);
  const visited = new Set<string>();
  const ordered: GraphNode[] = [];
  const mutableNodes = [...nodes];
  const mutableEdges = [...validEdges];

  const appendSubgraph = (targetId: string) => {
    if (visited.has(targetId)) return;
    try {
      const chain = resolveExecutionOrder(mutableNodes, mutableEdges, targetId);
      for (const node of chain) {
        if (!visited.has(node.id)) {
          visited.add(node.id);
          ordered.push(node);
        }
      }
    } catch {
      const node = nodes.find((n) => n.id === targetId);
      if (node && !visited.has(node.id)) {
        visited.add(node.id);
        ordered.push(node);
      }
    }
  };

  for (const sink of sinks) {
    appendSubgraph(sink.id);
  }
  for (const node of nodes) {
    appendSubgraph(node.id);
  }

  return ordered;
}

export function assignUniqueRefNames(
  orderedNodes: readonly GraphNode[],
): Map<string, string> {
  const usedNames = new Set<string>();
  const refNameById = new Map<string, string>();
  for (const node of orderedNodes) {
    const base = node.data.label.trim() || node.id;
    let candidate = base;
    let counter = 2;
    while (usedNames.has(candidate)) {
      candidate = `${base} (${counter})`;
      counter += 1;
    }
    usedNames.add(candidate);
    refNameById.set(node.id, candidate);
  }
  return refNameById;
}

export function serializeEdges(
  orderedNodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  refNameById: ReadonlyMap<string, string>,
): string[] {
  const nodeById = new Map(orderedNodes.map((n) => [n.id, n]));
  const topoIndex = new Map(orderedNodes.map((n, i) => [n.id, i]));

  const validEdges = edges
    .filter((e) => nodeById.has(e.source) && nodeById.has(e.target))
    .slice()
    .sort((a, b) => {
      const sa = topoIndex.get(a.source) ?? 0;
      const sb = topoIndex.get(b.source) ?? 0;
      if (sa !== sb) return sa - sb;
      const ta = topoIndex.get(a.target) ?? 0;
      const tb = topoIndex.get(b.target) ?? 0;
      if (ta !== tb) return ta - tb;
      const ha = `${a.sourceHandle ?? ""}:${a.targetHandle ?? ""}`;
      const hb = `${b.sourceHandle ?? ""}:${b.targetHandle ?? ""}`;
      return ha.localeCompare(hb);
    });

  if (validEdges.length === 0) {
    return [];
  }

  const outEdges = new Map<string, GraphEdge[]>();
  const inEdges = new Map<string, GraphEdge[]>();
  for (const edge of validEdges) {
    const o = outEdges.get(edge.source) ?? [];
    o.push(edge);
    outEdges.set(edge.source, o);
    const i = inEdges.get(edge.target) ?? [];
    i.push(edge);
    inEdges.set(edge.target, i);
  }

  const needsSourcePort = (edge: GraphEdge): string | null => {
    const src = nodeById.get(edge.source)!;
    const def = getNodeDefinition(src.data.kind);
    const handle = edge.sourceHandle ?? def.outputs[0] ?? null;
    if (!handle) return null;
    if (def.outputs.length > 1 || handle !== def.outputs[0]) {
      return handle;
    }
    return null;
  };

  const needsTargetPort = (edge: GraphEdge): string | null => {
    const dst = nodeById.get(edge.target)!;
    const def = getNodeDefinition(dst.data.kind);
    const handle = edge.targetHandle ?? def.inputs[0] ?? null;
    if (!handle) return null;
    if (def.inputs.length > 1 || handle !== def.inputs[0]) {
      return handle;
    }
    return null;
  };

  const usedEdges = new Set<GraphEdge>();
  const lines: string[] = [];

  for (const startEdge of validEdges) {
    if (usedEdges.has(startEdge)) continue;

    const srcIn: GraphEdge[] = inEdges.get(startEdge.source) ?? [];
    const srcOut: GraphEdge[] = outEdges.get(startEdge.source) ?? [];
    if (
      srcIn.length === 1 &&
      srcOut.length === 1 &&
      !usedEdges.has(srcIn[0]) &&
      needsSourcePort(srcIn[0]) === null &&
      needsTargetPort(srcIn[0]) === null &&
      needsSourcePort(startEdge) === null
    ) {
      continue;
    }

    usedEdges.add(startEdge);
    const srcPort = needsSourcePort(startEdge);
    const parts: string[] = [
      `${formatNodeRef(refNameById.get(startEdge.source)!)}${srcPort ? `.${srcPort}` : ""}`,
    ];

    let currentEdge: GraphEdge | null = startEdge;
    while (currentEdge !== null) {
      const dstPort = needsTargetPort(currentEdge);
      const dstRef = formatNodeRef(refNameById.get(currentEdge.target)!);

      const nextOut: GraphEdge[] = outEdges.get(currentEdge.target) ?? [];
      const nextIn: GraphEdge[] = inEdges.get(currentEdge.target) ?? [];
      const canChain =
        dstPort === null &&
        nextIn.length === 1 &&
        nextOut.length === 1 &&
        !usedEdges.has(nextOut[0]) &&
        needsSourcePort(nextOut[0]) === null;

      parts.push(`${dstRef}${dstPort ? `.${dstPort}` : ""}`);

      if (canChain) {
        const nextEdge: GraphEdge = nextOut[0];
        usedEdges.add(nextEdge);
        currentEdge = nextEdge;
      } else {
        currentEdge = null;
      }
    }

    lines.push(parts.join(" to "));
  }

  for (const edge of validEdges) {
    if (usedEdges.has(edge)) continue;
    usedEdges.add(edge);
    const srcPort = needsSourcePort(edge);
    const dstPort = needsTargetPort(edge);
    lines.push(
      `${formatNodeRef(refNameById.get(edge.source)!)}${srcPort ? `.${srcPort}` : ""} to ${formatNodeRef(refNameById.get(edge.target)!)}${dstPort ? `.${dstPort}` : ""}`,
    );
  }

  return lines;
}
