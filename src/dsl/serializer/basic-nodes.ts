import type {
  AggregateNodeData,
  CastNodeData,
  CleanNodeData,
  DeduplicateNodeData,
  FilterNodeData,
  FormulaNodeData,
  SelectNodeData,
  SourceNodeData,
} from "@/engine/types";
import { escapeDslString, formatColName } from "../id";
import {
  formatBlock,
  formatFilterOperator,
  formatFilterValue,
  formatNodeRef,
  formatScalarValue,
  getNodeColor,
} from "./formatters";

const RENAME_FORBIDDEN = new Set(["to"]);

export function serializeSourceNode(
  data: SourceNodeData,
  refName: string,
): string {
  const color = getNodeColor(data);
  const colorSuffix = color ? ` color ${escapeDslString(color)}` : "";
  return `source ${formatNodeRef(refName)} is ${escapeDslString(data.fileName)}${colorSuffix}`;
}

export function serializeSelectNode(
  data: SelectNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  const cols = data.columns.filter((c) => c.trim().length > 0);
  if (cols.length > 0) {
    lines.push(`${data.mode}: ${cols.map((c) => formatColName(c)).join(", ")}`);
  }
  const validRenames = data.renames.filter(
    (r) => r.from.trim().length > 0 && r.to.trim().length > 0,
  );
  if (validRenames.length > 0) {
    const items = validRenames.map(
      (r) =>
        `${formatColName(r.from, RENAME_FORBIDDEN)} to ${formatColName(r.to)}`,
    );
    lines.push(`rename: ${items.join(", ")}`);
  }
  return formatBlock("select", refName, lines, getNodeColor(data));
}

export function serializeCastNode(data: CastNodeData, refName: string): string {
  const lines = data.casts
    .filter((c) => c.column.trim().length > 0)
    .map((c) => `${formatColName(c.column)}: ${c.type}${c.tryCast ? "" : "!"}`);
  return formatBlock("cast", refName, lines, getNodeColor(data));
}

export function serializeFilterNode(
  data: FilterNodeData,
  refName: string,
): string {
  const valid = data.conditions.filter((c) => c.column.trim().length > 0);
  const lines = valid.map((cond, idx) => {
    const prefix =
      idx === 0
        ? ""
        : `${(cond.combinator ?? data.combinator).toLowerCase()} `;
    const col = formatColName(cond.column);
    const op = formatFilterOperator(cond.operator);
    if (cond.operator === "IS NULL" || cond.operator === "IS NOT NULL") {
      return `${prefix}${col} ${op}`;
    }
    return `${prefix}${col} ${op} ${formatFilterValue(cond.value, cond.operator)}`;
  });
  return formatBlock("filter", refName, lines, getNodeColor(data));
}

export function serializeFormulaNode(
  data: FormulaNodeData,
  refName: string,
): string {
  const lines = data.fields
    .filter((f) => f.name.trim().length > 0 && f.expression.trim().length > 0)
    .map((f) => {
      const expr = f.expression.trim();
      const needsTriple =
        expr.includes("\n") || expr.includes("\r") || expr.includes("}");
      if (needsTriple) {
        return `${formatColName(f.name)}: """\n${expr}\n  """`;
      }
      return `${formatColName(f.name)}: ${expr}`;
    });
  return formatBlock("formula", refName, lines, getNodeColor(data));
}

export function serializeCleanNode(
  data: CleanNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  for (const rule of data.rules) {
    if (!rule.column.trim()) continue;
    const actions: string[] = [];
    if (rule.trim) actions.push("trim");
    if (rule.collapseSpaces) actions.push("collapse_spaces");
    if (rule.caseTransform !== "none") actions.push(rule.caseTransform);
    if (rule.coalesceValue !== "") {
      actions.push(`coalesce(${formatScalarValue(rule.coalesceValue)})`);
    }
    if (actions.length > 0) {
      lines.push(`${formatColName(rule.column)}: ${actions.join(", ")}`);
    }
  }
  return formatBlock("clean", refName, lines, getNodeColor(data));
}

export function serializeDeduplicateNode(
  data: DeduplicateNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  const keys = data.keys.filter((k) => k.trim().length > 0);
  if (keys.length > 0) {
    lines.push(`by: ${keys.map((k) => formatColName(k)).join(", ")}`);
  }
  if (data.orderBy.trim().length > 0) {
    lines.push(`order: ${formatColName(data.orderBy)} ${data.orderDir}`);
  }
  return formatBlock("deduplicate", refName, lines, getNodeColor(data));
}

export function serializeAggregateNode(
  data: AggregateNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  const groups = data.groupBy.filter((c) => c.trim().length > 0);
  if (groups.length > 0) {
    lines.push(`by: ${groups.map((c) => formatColName(c)).join(", ")}`);
  }
  for (const agg of data.aggregations) {
    if (agg.fn !== "COUNT" && !agg.column.trim()) continue;
    const alias =
      agg.alias.trim() ||
      `${agg.fn.toLowerCase()}_${agg.column.trim() || "all"}`;
    const arg =
      agg.fn === "COUNT" && !agg.column.trim() ? "*" : formatColName(agg.column);
    lines.push(`${formatColName(alias)}: ${agg.fn}(${arg})`);
  }
  return formatBlock("aggregate", refName, lines, getNodeColor(data));
}
