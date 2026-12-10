import {
  escapeIdentifier,
  escapeSqlString,
  formatSqlValue,
  isNumericOrBooleanLiteral,
  isStringColumnType,
} from "../sql-utils";
import type { CleanNodeData } from "../types";
import { defineNode } from "./types";

export const cleanNodeDef = defineNode<CleanNodeData>({
  kind: "clean",
  title: "Clean",
  description: "Trim, регистр, замена NULL",
  category: "Базовые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "clean",
    label: "Clean",
    rules: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const colTypes = ctx.inputColumnTypes?.in;
    const columnExprs = new Map<string, { expr: string; isVarchar: boolean }>();

    for (const rule of data.rules) {
      if (!rule.column.trim()) {
        continue;
      }

      const col = escapeIdentifier(rule.column);
      const colType = colTypes?.[rule.column];
      const current = columnExprs.get(rule.column) ?? {
        expr: col,
        isVarchar: isStringColumnType(colType),
      };

      let { expr, isVarchar } = current;

      if (rule.collapseSpaces) {
        expr = `regexp_replace(CAST(${expr} AS VARCHAR), '\\s+', ' ', 'g')`;
        isVarchar = true;
      }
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
      } else if (rule.caseTransform === "title") {
        expr = `list_aggregate(list_transform(string_split(LOWER(CAST(${expr} AS VARCHAR)), ' '), lambda w: UPPER(LEFT(w, 1)) || SUBSTR(w, 2)), 'string_agg', ' ')`;
        isVarchar = true;
      }
      if (rule.coalesceValue !== "") {
        if (isVarchar) {
          expr = `COALESCE(${expr}, ${escapeSqlString(rule.coalesceValue)})`;
        } else if (isNumericOrBooleanLiteral(rule.coalesceValue)) {
          expr = `COALESCE(${expr}, ${formatSqlValue(rule.coalesceValue, colType)})`;
        } else {
          expr = `COALESCE(CAST(${expr} AS VARCHAR), ${escapeSqlString(rule.coalesceValue)})`;
          isVarchar = true;
        }
      }

      if (expr !== col) {
        columnExprs.set(rule.column, { expr, isVarchar });
      }
    }

    const replacements = Array.from(columnExprs.entries()).map(
      ([column, { expr }]) => `${expr} AS ${escapeIdentifier(column)}`,
    );

    const sql =
      replacements.length === 0
        ? `SELECT * FROM ${parent}`
        : `SELECT * REPLACE (${replacements.join(", ")}) FROM ${parent}`;

    return {
      ctes: [{ name: ctx.cteName, sql }],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) => `Правил: ${data.rules.length}`,
});
