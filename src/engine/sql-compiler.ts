import { resolveExecutionOrder } from "./dag";
import type {
  CleanNodeData,
  FilterCondition,
  FilterNodeData,
  GraphEdge,
  GraphNode,
} from "./types";

export function escapeSqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function escapeIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function formatSqlValue(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return "''";
  }
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.toLowerCase() === "true" || trimmed.toLowerCase() === "false") {
    return trimmed.toUpperCase();
  }
  return escapeSqlString(raw);
}

function compileFilterCondition(cond: FilterCondition): string {
  const col = escapeIdentifier(cond.column);
  if (cond.operator === "IS NULL" || cond.operator === "IS NOT NULL") {
    return `${col} ${cond.operator}`;
  }
  if (cond.operator === "LIKE" || cond.operator === "ILIKE") {
    return `CAST(${col} AS VARCHAR) ${cond.operator} ${escapeSqlString(cond.value)}`;
  }
  return `${col} ${cond.operator} ${formatSqlValue(cond.value)}`;
}

function compileFilterNode(data: FilterNodeData, parentCte: string): string {
  const validConditions = data.conditions.filter(
    (c) => c.column.trim().length > 0,
  );
  if (validConditions.length === 0) {
    return `SELECT * FROM ${parentCte}`;
  }

  const predicates = validConditions
    .map((cond, index) => {
      const expr = compileFilterCondition(cond);
      if (index === 0) {
        return expr;
      }
      const joiner = cond.combinator ?? data.combinator;
      return `${joiner} ${expr}`;
    })
    .join(" ");

  return `SELECT * FROM ${parentCte} WHERE ${predicates}`;
}

function compileCleanNode(data: CleanNodeData, parentCte: string): string {
  const replacements: string[] = [];

  for (const rule of data.rules) {
    if (!rule.column.trim()) {
      continue;
    }

    const col = escapeIdentifier(rule.column);
    let expr = col;

    if (rule.trim) {
      expr = `TRIM(CAST(${expr} AS VARCHAR))`;
    }
    if (rule.caseTransform === "lower") {
      expr = `LOWER(CAST(${expr} AS VARCHAR))`;
    } else if (rule.caseTransform === "upper") {
      expr = `UPPER(CAST(${expr} AS VARCHAR))`;
    }
    if (rule.coalesceValue !== "") {
      expr = `COALESCE(${expr}, ${formatSqlValue(rule.coalesceValue)})`;
    }

    if (expr !== col) {
      replacements.push(`${expr} AS ${col}`);
    }
  }

  if (replacements.length === 0) {
    return `SELECT * FROM ${parentCte}`;
  }

  return `SELECT * REPLACE (${replacements.join(", ")}) FROM ${parentCte}`;
}

export interface CompiledQuery {
  /** Полный SQL-запрос с CTE (без LIMIT) */
  sql: string;
  /** Имя финальной CTE для targetNodeId */
  finalCte: string;
}

/**
 * Компилирует подграф до targetNodeId в единый DuckDB SQL-запрос с цепочкой CTE.
 */
export function compilePipelineToSql(
  nodes: GraphNode[],
  edges: GraphEdge[],
  targetNodeId: string,
): CompiledQuery {
  const orderedNodes = resolveExecutionOrder(nodes, edges, targetNodeId);

  const parentsMap = new Map<string, string[]>();
  for (const edge of edges) {
    const parents = parentsMap.get(edge.target) ?? [];
    parents.push(edge.source);
    parentsMap.set(edge.target, parents);
  }

  const cteNames = new Map<string, string>();
  const cteClauses: string[] = [];

  orderedNodes.forEach((node, index) => {
    const cteName = `step_${index}`;
    cteNames.set(node.id, cteName);

    const { data } = node;

    if (data.kind === "source") {
      const sql = `SELECT * FROM ${escapeSqlString(data.fileName)}`;
      cteClauses.push(`${cteName} AS (${sql})`);
      return;
    }

    const parentIds = parentsMap.get(node.id) ?? [];
    const parentCte = parentIds
      .map((id) => cteNames.get(id))
      .find((name): name is string => Boolean(name));

    if (!parentCte) {
      throw new Error(
        `Нода "${data.label}" не подключена к источнику данных`,
      );
    }

    let bodySql: string;
    if (data.kind === "filter") {
      bodySql = compileFilterNode(data, parentCte);
    } else {
      bodySql = compileCleanNode(data, parentCte);
    }

    cteClauses.push(`${cteName} AS (${bodySql})`);
  });

  const finalCte = cteNames.get(targetNodeId);
  if (!finalCte) {
    throw new Error(`Не удалось скомпилировать ноду "${targetNodeId}"`);
  }

  return {
    sql: `WITH\n  ${cteClauses.join(",\n  ")}\nSELECT * FROM ${finalCte}`,
    finalCte,
  };
}
