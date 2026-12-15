import type {
  FuzzyNodeData,
  JoinNodeData,
  UnionNodeData,
} from "@/engine/types";
import { escapeDslString, formatColName } from "../id";
import { formatBlock, getNodeColor } from "./formatters";

const JOIN_FORBIDDEN = new Set(["is"]);

export function serializeJoinNode(data: JoinNodeData, refName: string): string {
  const lines: string[] = [];
  lines.push(`type: ${data.joinType}`);
  const validKeys = data.keys.filter(
    (k) => k.left.trim().length > 0 && k.right.trim().length > 0,
  );
  if (validKeys.length > 0) {
    const pairs = validKeys.map(
      (k) =>
        `${formatColName(k.left, JOIN_FORBIDDEN)} is ${formatColName(k.right)}`,
    );
    lines.push(`on: ${pairs.join(", ")}`);
  }
  if (data.rightSuffix !== "_right") {
    lines.push(`suffix: ${escapeDslString(data.rightSuffix)}`);
  }
  return formatBlock("join", refName, lines, getNodeColor(data));
}

export function serializeUnionNode(
  data: UnionNodeData,
  refName: string,
): string {
  return formatBlock(
    "union",
    refName,
    [`distinct: ${data.distinct}`],
    getNodeColor(data),
  );
}

export function serializeFuzzyNode(
  data: FuzzyNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  if (data.leftColumn.trim() && data.rightColumn.trim()) {
    lines.push(
      `on: ${formatColName(data.leftColumn)} ~= ${formatColName(data.rightColumn)}`,
    );
  }
  lines.push(`algo: ${data.algorithm}`);
  lines.push(`threshold: ${data.threshold}`);
  lines.push(`best_only: ${data.keepBestOnly}`);
  if (data.rightSuffix !== "_right") {
    lines.push(`suffix: ${escapeDslString(data.rightSuffix)}`);
  }
  return formatBlock("fuzzy", refName, lines, getNodeColor(data));
}
