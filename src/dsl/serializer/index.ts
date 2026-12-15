import type { Edge, Node } from "@xyflow/react";
import type { GraphEdge, GraphNode, PipelineNodeData } from "@/engine/types";
import { collectDefineBlocks } from "./custom-nodes";
import { serializeNode } from "./node-serializer";
import {
  assignUniqueRefNames,
  getTopologicalOrder,
  serializeEdges,
} from "./topology";

export function serializeGraphToDsl(
  nodes: readonly (GraphNode | Node<PipelineNodeData>)[],
  edges: readonly (GraphEdge | Edge)[],
): string {
  if (nodes.length === 0) {
    return "";
  }

  const orderedNodes = getTopologicalOrder(nodes, edges);
  const refNameById = assignUniqueRefNames(orderedNodes);

  const defineBlocks = collectDefineBlocks(orderedNodes);
  const nodeBlocks = orderedNodes.map((node) =>
    serializeNode(node.data, refNameById.get(node.id)!),
  );
  const edgeLines = serializeEdges(orderedNodes, edges, refNameById);

  const sections: string[] = [];
  if (defineBlocks.length > 0) {
    sections.push(defineBlocks.join("\n\n"));
  }
  if (nodeBlocks.length > 0) {
    sections.push(nodeBlocks.join("\n\n"));
  }
  if (edgeLines.length > 0) {
    sections.push(edgeLines.join("\n"));
  }

  return sections.join("\n\n") + "\n";
}
