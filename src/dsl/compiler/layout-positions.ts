import type { Edge, Node } from "@xyflow/react";
import { SerializedGraphSchema, serializeGraph } from "@/engine/graph-schema";
import { computeLayeredLayout } from "@/engine/layout";
import type { PipelineNodeData } from "@/engine/types";
import type { DslDiagnostic, SourceLocation } from "../ast";
import { diagAt, type CompiledNodeMeta } from "./diagnostics";

export function positionCompiledNodes(
  orderedMeta: readonly CompiledNodeMeta[],
  edges: readonly Edge[],
  existingNodes?: readonly Node<PipelineNodeData>[],
): Node<PipelineNodeData>[] {
  const rawNodes = orderedMeta.map((m) => m.node);
  const laidOutNodes = computeLayeredLayout(rawNodes, [...edges]);

  const existingById = new Map<string, Node<PipelineNodeData>>();
  const existingByLabel = new Map<string, Node<PipelineNodeData>>();
  if (existingNodes) {
    for (const existing of existingNodes) {
      existingById.set(existing.id, existing);
      if (!existingByLabel.has(existing.data.label)) {
        existingByLabel.set(existing.data.label, existing);
      }
    }
  }

  const occupiedCoords = new Set<string>();
  const finalNodes: Node<PipelineNodeData>[] = [];
  const matchedFlags: boolean[] = [];

  for (const node of laidOutNodes) {
    const matched =
      existingById.get(node.id) ?? existingByLabel.get(node.data.label);
    if (matched) {
      const pos = { x: matched.position.x, y: matched.position.y };
      occupiedCoords.add(`${pos.x}:${pos.y}`);
      finalNodes.push({ ...node, position: pos });
      matchedFlags.push(true);
    } else {
      finalNodes.push(node);
      matchedFlags.push(false);
    }
  }

  // Nudge newly placed nodes if their layout coordinate collides exactly with an existing preserved node
  for (let i = 0; i < finalNodes.length; i += 1) {
    if (matchedFlags[i]) continue;
    const { x } = finalNodes[i].position;
    let { y } = finalNodes[i].position;
    while (occupiedCoords.has(`${x}:${y}`)) {
      y += 140;
    }
    occupiedCoords.add(`${x}:${y}`);
    if (y !== finalNodes[i].position.y) {
      finalNodes[i] = { ...finalNodes[i], position: { x, y } };
    }
  }

  return finalNodes;
}

export function validateCompiledGraph(
  finalNodes: Node<PipelineNodeData>[],
  edges: Edge[],
  orderedMeta: readonly CompiledNodeMeta[],
  fallbackLoc: SourceLocation,
): DslDiagnostic[] {
  const serialized = serializeGraph(finalNodes, edges);
  const validation = SerializedGraphSchema.safeParse(serialized);
  if (validation.success) {
    return [];
  }

  return validation.error.issues.map((issue) => {
    let loc: SourceLocation = fallbackLoc;
    if (issue.path[0] === "nodes" && typeof issue.path[1] === "number") {
      const meta = orderedMeta[issue.path[1]];
      if (meta) {
        loc = meta.loc;
      }
    }
    return diagAt(`Ошибка валидации схемы графа: ${issue.message}`, loc);
  });
}
