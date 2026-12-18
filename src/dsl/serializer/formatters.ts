import { isNumericOrBooleanLiteral } from "@/engine/sql-utils";
import type { FilterOperator } from "@/engine/types";
import { escapeDslString } from "../id";

export function getNodeColor(data: Record<string, unknown>): string | undefined {
  return typeof data.color === "string" && data.color.trim().length > 0
    ? data.color.trim()
    : undefined;
}

export function formatNodeRef(name: string): string {
  return escapeDslString(name);
}

export function formatBlock(
  kindKeyword: string,
  refName: string,
  lines: string[],
  color?: string,
): string {
  const allLines = color ? [`color: ${escapeDslString(color)}`, ...lines] : lines;
  if (allLines.length === 0) {
    return `${kindKeyword} ${formatNodeRef(refName)} {}`;
  }
  const body = allLines.map((line) => `  ${line}`).join("\n");
  return `${kindKeyword} ${formatNodeRef(refName)} {\n${body}\n}`;
}

export function formatTripleString(content: string, indent: string): string {
  const normalized = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const body = lines
    .map((line) => (line.length > 0 ? `${indent}${line}` : ""))
    .join("\n");
  return `${indent}"""\n${body}\n${indent}"""`;
}

const PARAM_REF_PATTERN = /^\$(?:[A-Za-z_][A-Za-z0-9_]*|\{[A-Za-z_][A-Za-z0-9_]*\})$/;

export function formatScalarValue(value: string): string {
  const trimmed = value.trim();
  if (PARAM_REF_PATTERN.test(trimmed)) {
    return trimmed;
  }
  if (trimmed !== "" && isNumericOrBooleanLiteral(trimmed)) {
    return trimmed.toLowerCase() === "true" ||
      trimmed.toLowerCase() === "false"
      ? trimmed.toLowerCase()
      : trimmed;
  }
  return escapeDslString(value);
}

export function formatFilterOperator(op: FilterOperator): string {
  switch (op) {
    case "=":
      return "is";
    case "!=":
      return "is not";
    case "LIKE":
      return "like";
    case "ILIKE":
      return "ilike";
    case "IS NULL":
      return "is null";
    case "IS NOT NULL":
      return "is not null";
    default:
      return op;
  }
}

export function formatFilterValue(
  value: string,
  operator: FilterOperator,
): string {
  if (operator === "LIKE" || operator === "ILIKE") {
    return escapeDslString(value);
  }
  return formatScalarValue(value);
}
