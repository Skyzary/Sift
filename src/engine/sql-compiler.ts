import { buildParentsMap, resolveExecutionOrder } from "./dag";
import type {
  CleanNodeData,
  FilterCondition,
  FilterNodeData,
  FilterOperator,
  GraphEdge,
  GraphNode,
} from "./types";

const ALLOWED_FILTER_OPERATORS = new Set<FilterOperator>([
  "=",
  "!=",
  ">",
  ">=",
  "<",
  "<=",
  "LIKE",
  "ILIKE",
  "IS NULL",
  "IS NOT NULL",
]);

const ALLOWED_COMBINATORS = new Set<"AND" | "OR">(["AND", "OR"]);

const STRING_TYPE_PATTERN = /^(VARCHAR|CHAR|TEXT|STRING|UUID|BPCHAR)/i;
const NUMERIC_LITERAL_PATTERN = /^-?(0|[1-9]\d*)(\.\d+)?$/;

export function escapeSqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function escapeIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function isStringColumnType(columnType?: string): boolean {
  return columnType ? STRING_TYPE_PATTERN.test(columnType.trim()) : false;
}

function formatSqlValue(raw: string, columnType?: string): string {
  if (raw === "") {
    return "''";
  }
  if (isStringColumnType(columnType)) {
    return escapeSqlString(raw);
  }
  if (NUMERIC_LITERAL_PATTERN.test(raw)) {
    return raw;
  }
  if (raw.toLowerCase() === "true" || raw.toLowerCase() === "false") {
    return raw.toUpperCase();
  }
  return escapeSqlString(raw);
}

function validateOperator(operator: string): asserts operator is FilterOperator {
  if (!ALLOWED_FILTER_OPERATORS.has(operator as FilterOperator)) {
    throw new Error(`Недопустимый оператор фильтрации: "${operator}"`);
  }
}

function validateCombinator(combinator: string): asserts combinator is "AND" | "OR" {
  if (!ALLOWED_COMBINATORS.has(combinator as "AND" | "OR")) {
    throw new Error(`Недопустимый логический оператор: "${combinator}"`);
  }
}

function compileFilterCondition(
  cond: FilterCondition,
  columnTypes?: ReadonlyMap<string, string>,
): string {
  validateOperator(cond.operator);
  const col = escapeIdentifier(cond.column);
  if (cond.operator === "IS NULL" || cond.operator === "IS NOT NULL") {
    return `${col} ${cond.operator}`;
  }
  if (cond.operator === "LIKE" || cond.operator === "ILIKE") {
    return `CAST(${col} AS VARCHAR) ${cond.operator} ${escapeSqlString(cond.value)}`;
  }
  const colType = columnTypes?.get(cond.column);
  return `${col} ${cond.operator} ${formatSqlValue(cond.value, colType)}`;
}

function compileFilterNode(
  data: FilterNodeData,
  parentCte: string,
  columnTypes?: ReadonlyMap<string, string>,
): string {
  const validConditions = data.conditions.filter(
    (c) => c.column.trim().length > 0,
  );
  if (validConditions.length === 0) {
    return `SELECT * FROM ${parentCte}`;
  }

  let predicate = compileFilterCondition(validConditions[0], columnTypes);
  for (let i = 1; i < validConditions.length; i += 1) {
    const cond = validConditions[i];
    const joiner = cond.combinator ?? data.combinator;
    validateCombinator(joiner);
    const expr = compileFilterCondition(cond, columnTypes);
    predicate = `(${predicate} ${joiner} ${expr})`;
  }

  return `SELECT * FROM ${parentCte} WHERE ${predicate}`;
}

function compileCleanNode(
  data: CleanNodeData,
  parentCte: string,
  columnTypes?: ReadonlyMap<string, string>,
): string {
  const columnExprs = new Map<string, { expr: string; isVarchar: boolean }>();

  for (const rule of data.rules) {
    if (!rule.column.trim()) {
      continue;
    }

    const col = escapeIdentifier(rule.column);
    const colType = columnTypes?.get(rule.column);
    const current = columnExprs.get(rule.column) ?? {
      expr: col,
      isVarchar: isStringColumnType(colType),
    };

    let { expr, isVarchar } = current;

    if (rule.trim) {
      expr = `TRIM(CAST(${expr} AS VARCHAR))`;
      isVarchar = true;
    }
    if (rule.caseTransform === "lower") {
      expr = `LOWER(CAST(${expr} AS VARCHAR))`;
      isVarchar = true;
    } else if (rule.caseTransform === "upper") {
      expr = `UPPER(CAST(${expr} AS VARCHAR))`;
      isVarchar = true;
    }
    if (rule.coalesceValue !== "") {
      const coalesceLiteral = isVarchar
        ? escapeSqlString(rule.coalesceValue)
        : formatSqlValue(rule.coalesceValue, colType);
      expr = `COALESCE(${expr}, ${coalesceLiteral})`;
    }

    if (expr !== col) {
      columnExprs.set(rule.column, { expr, isVarchar });
    }
  }

  const replacements = Array.from(columnExprs.entries()).map(
    ([column, { expr }]) => `${expr} AS ${escapeIdentifier(column)}`,
  );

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
  columnTypes?: ReadonlyMap<string, string>,
): CompiledQuery {
  const orderedNodes = resolveExecutionOrder(nodes, edges, targetNodeId);
  const parentsMap = buildParentsMap(edges);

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
    const parentCtes = parentIds
      .map((id) => cteNames.get(id))
      .filter((name): name is string => Boolean(name));

    if (parentCtes.length === 0) {
      throw new Error(
        `Нода "${data.label}" не подключена к источнику данных`,
      );
    }
    if (parentCtes.length > 1) {
      throw new Error(
        `Нода "${data.label}" поддерживает только один вход (подключено: ${parentCtes.length})`,
      );
    }

    const parentCte = parentCtes[0];
    let bodySql: string;
    switch (data.kind) {
      case "filter":
        bodySql = compileFilterNode(data, parentCte, columnTypes);
        break;
      case "clean":
        bodySql = compileCleanNode(data, parentCte, columnTypes);
        break;
      default: {
        const exhaustiveCheck: never = data;
        throw new Error(
          `Неподдерживаемый тип ноды: ${String(exhaustiveCheck)}`,
        );
      }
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
