import type { CustomNodeData, GraphNode } from "@/engine/types";
import { escapeDslString } from "../id";
import { formatNodeRef, formatScalarValue, getNodeColor } from "./formatters";
import { serializeNode } from "./node-serializer";
import {
  assignUniqueRefNames,
  getTopologicalOrder,
  serializeEdges,
} from "./topology";

export function serializeUseNode(
  data: CustomNodeData,
  refName: string,
): string {
  const templateName = data.templateName.trim() || data.label || "custom";
  const defaultMap = new Map(data.params.map((p) => [p.name, p.defaultValue]));
  const overrides: string[] = [];

  for (const [key, val] of Object.entries(data.paramValues)) {
    const defVal = defaultMap.get(key);
    if (defVal === undefined || val !== defVal) {
      overrides.push(`${key}: ${formatScalarValue(val)}`);
    }
  }

  const color = getNodeColor(data);
  if (overrides.length === 0) {
    const colorSuffix = color ? ` color ${escapeDslString(color)}` : "";
    return `use ${formatNodeRef(templateName)} ${formatNodeRef(refName)}${colorSuffix}`;
  }

  const allLines = color
    ? [`color: ${escapeDslString(color)}`, ...overrides]
    : overrides;
  const body = allLines.map((line) => `  ${line}`).join("\n");
  return `use ${formatNodeRef(templateName)} ${formatNodeRef(refName)} {\n${body}\n}`;
}

export function serializeDefineTemplate(data: CustomNodeData): string {
  const templateName = data.templateName.trim() || data.label || "custom";
  const paramsHeader =
    data.params.length > 0
      ? `(${data.params
          .map((p) =>
            p.defaultValue !== ""
              ? `${p.name} = ${formatScalarValue(p.defaultValue)}`
              : p.name,
          )
          .join(", ")})`
      : "";

  const innerGraphNodes: GraphNode[] = data.nodes.map((n) => ({
    id: n.id,
    data: n.data,
  }));
  const ordered = getTopologicalOrder(innerGraphNodes, data.edges);
  const refNames = assignUniqueRefNames(ordered);

  const innerNodeBlocks = ordered.map((n) =>
    serializeNode(n.data, refNames.get(n.id)!),
  );
  const innerEdgeLines = serializeEdges(ordered, data.edges, refNames);

  const sections: string[] = [];
  if (innerNodeBlocks.length > 0) {
    sections.push(innerNodeBlocks.join("\n\n"));
  }
  if (innerEdgeLines.length > 0) {
    sections.push(innerEdgeLines.join("\n"));
  }

  if (sections.length === 0) {
    return `define ${formatNodeRef(templateName)}${paramsHeader} {}`;
  }

  const indented = sections
    .join("\n\n")
    .split("\n")
    .map((line) => (line.length > 0 ? `  ${line}` : ""))
    .join("\n");

  return `define ${formatNodeRef(templateName)}${paramsHeader} {\n${indented}\n}`;
}

export function collectDefineBlocks(nodes: readonly GraphNode[]): string[] {
  const seen = new Set<string>();
  const blocks: string[] = [];

  const visit = (list: readonly GraphNode[]): void => {
    for (const node of list) {
      if (node.data.kind !== "customNode") continue;
      // Visit nested custom nodes first so dependencies appear before dependents
      const nested: GraphNode[] = node.data.nodes.map((n) => ({
        id: n.id,
        data: n.data,
      }));
      visit(nested);

      const templateName = node.data.templateName.trim() || node.data.label;
      if (!seen.has(templateName)) {
        seen.add(templateName);
        blocks.push(serializeDefineTemplate(node.data));
      }
    }
  };

  visit(nodes);
  return blocks;
}
