import { escapeIdentifier, formatSqlValue } from "../sql-utils";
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
