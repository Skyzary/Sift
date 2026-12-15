import type { LinkTypeNodeData, ObjectTypeNodeData } from "@/engine/types";
import { escapeDslString, formatColName } from "../id";
import { formatBlock, getNodeColor } from "./formatters";

export function serializeObjectTypeNode(
  data: ObjectTypeNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  if (data.name.trim() && data.name !== refName) {
    lines.push(`name: ${escapeDslString(data.name)}`);
  }
  if (data.primaryKey.trim()) {
    lines.push(`pk: ${formatColName(data.primaryKey)}`);
  }
  if (data.titleColumn.trim()) {
    lines.push(`title: ${formatColName(data.titleColumn)}`);
  }
  const props = data.properties.filter((p) => p.trim().length > 0);
  if (props.length > 0) {
    lines.push(`properties: ${props.map((p) => formatColName(p)).join(", ")}`);
  }
  for (const link of data.links) {
    if (
      !link.name.trim() ||
      !link.foreignKey.trim() ||
      !link.targetObjectType.trim()
    ) {
      continue;
    }
    lines.push(
      `link ${formatColName(link.name)}: ${formatColName(link.foreignKey)} to ${escapeDslString(link.targetObjectType)}`,
    );
  }
  return formatBlock("object_type", refName, lines, getNodeColor(data));
}

export function serializeLinkTypeNode(
  data: LinkTypeNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  if (data.name.trim() && data.name !== refName) {
    lines.push(`name: ${escapeDslString(data.name)}`);
  }
  if (data.sourceObjectType.trim() && data.sourceKey.trim()) {
    lines.push(
      `from: ${escapeDslString(data.sourceObjectType)}.${formatColName(data.sourceKey)}`,
    );
  }
  if (data.targetObjectType.trim() && data.targetKey.trim()) {
    lines.push(
      `to: ${escapeDslString(data.targetObjectType)}.${formatColName(data.targetKey)}`,
    );
  }
  return formatBlock("link_type", refName, lines, getNodeColor(data));
}
