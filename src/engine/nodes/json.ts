import {
  chain,
  escapeIdentifier,
  escapeSqlString,
  isStringColumnType,
  makeUniqueColumnName,
} from "../sql-utils";
import type { JsonNodeData, JsonOperation } from "../types";
import { defineNode } from "./types";

function isNativeListType(columnType?: string): boolean {
  if (!columnType) return false;
  const t = columnType.trim();
  return t.endsWith("[]") || /^LIST\b/i.test(t) || /^ARRAY\b/i.test(t);
}

function isJsonOrStringType(columnType?: string): boolean {
  if (!columnType) return false;
  return isStringColumnType(columnType) || /^JSON$/i.test(columnType.trim());
}

/**
 * Извлекает имена верхнеуровневых полей из DuckDB-типа STRUCT(a INT, "b c" VARCHAR, ...).
 */
function parseStructFieldNames(columnType?: string): string[] | null {
  if (!columnType) return null;
  const trimmed = columnType.trim();
  if (!/^STRUCT\s*\(/i.test(trimmed) || !trimmed.endsWith(")")) {
    return null;
  }
  const inner = trimmed.slice(trimmed.indexOf("(") + 1, -1);
  const fields: string[] = [];
  let depth = 0;
  let inQuotes = false;
  let start = 0;

  const pushSegment = (segment: string) => {
    const s = segment.trim();
    if (!s) return;
    if (s.startsWith('"')) {
      let i = 1;
      let name = "";
      while (i < s.length) {
        if (s[i] === '"' && s[i + 1] === '"') {
          name += '"';
          i += 2;
        } else if (s[i] === '"') {
          break;
        } else {
          name += s[i];
          i += 1;
        }
      }
      if (name) fields.push(name);
    } else {
      const match = /^([^\s]+)/.exec(s);
      if (match) fields.push(match[1]);
    }
  };

  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch === '"') {
      if (inQuotes && inner[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") depth -= 1;
      else if (ch === "," && depth === 0) {
        pushSegment(inner.slice(start, i));
        start = i + 1;
      }
    }
  }
  pushSegment(inner.slice(start));
  return fields.length > 0 ? fields : null;
}

function compileJsonOp(
  op: JsonOperation,
  prev: string,
  label: string,
  colType: string | undefined,
  existingCols: string[],
): string {
  const col = escapeIdentifier(op.column);
  switch (op.op) {
    case "json_extract": {
      const alias = escapeIdentifier(
        op.alias.trim() || `${op.column}_extracted`,
      );
      const path = escapeSqlString(op.path.trim() || "$");
      return `SELECT *, CASE WHEN json_valid(${col}) THEN json_extract_string(${col}, ${path}) ELSE NULL END AS ${alias} FROM ${prev}`;
    }
    case "unnest": {
      const alias = escapeIdentifier(op.alias.trim() || op.column);
      const listExpr = isNativeListType(colType)
        ? `_src.${col}`
        : `CASE WHEN json_valid(CAST(_src.${col} AS VARCHAR)) THEN TRY_CAST(CAST(_src.${col} AS VARCHAR) AS JSON[]) ELSE NULL END`;
      return `SELECT _src.* EXCLUDE (${col}), _u.__sift_unnest_val AS ${alias} FROM ${prev} _src LEFT JOIN LATERAL (SELECT UNNEST(${listExpr}) AS __sift_unnest_val) _u ON TRUE`;
    }
    case "struct_flatten": {
      if (isJsonOrStringType(colType)) {
        throw new Error(
          `Нода "${label}": операция struct_flatten работает только с нативными STRUCT-колонками (колонка "${op.column}" имеет тип ${colType}). Для JSON-строк используйте json_extract`,
        );
      }
      const structFields = parseStructFieldNames(colType);
      if (structFields && existingCols.length > 0) {
        const remainingLower = new Set(
          existingCols
            .filter((c) => c.toLowerCase() !== op.column.toLowerCase())
            .map((c) => c.toLowerCase()),
        );
        const fieldSelects = structFields.map((field) => {
          const outName = makeUniqueColumnName(field, remainingLower);
          return `${col}.${escapeIdentifier(field)} AS ${escapeIdentifier(outName)}`;
        });
        return `SELECT * EXCLUDE (${col}), ${fieldSelects.join(", ")} FROM ${prev}`;
      }
      return `SELECT * EXCLUDE (${col}), UNNEST(${col}) FROM ${prev}`;
    }
  }
}

export const jsonNodeDef = defineNode<JsonNodeData>({
  kind: "json",
  title: "JSON / Struct",
  description: "Извлечение JSON-полей, UNNEST списков и структур",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["out"],
  needsInputColumns: true,
  createData: () => ({
    kind: "json",
    label: "JSON / Struct",
    operations: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const valid = data.operations.filter((o) => o.column.trim().length > 0);
    if (valid.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const colTypes = ctx.inputColumnTypes?.in ?? {};
    const existingCols = ctx.inputColumns.in ?? [];

    const bodies = valid.map(
      (op, idx) => (prev: string) =>
        compileJsonOp(
          op,
          prev,
          data.label,
          idx === 0 ? colTypes[op.column] : colTypes[op.column],
          existingCols,
        ),
    );
    const { ctes, lastCte } = chain(ctx.cteName, parent, bodies);
    return { ctes, outputs: { out: lastCte } };
  },
  summary: (data) => `Операций: ${data.operations.length}`,
});
