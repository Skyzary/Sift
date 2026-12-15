import { escapeIdentifier } from "../sql-utils";
import type { FormulaField, FormulaNodeData } from "../types";
import { defineNode } from "./types";

export const formulaNodeDef = defineNode<FormulaNodeData>({
  kind: "formula",
  title: "Formula",
  description: "Вычисляемые поля (SQL-выражения)",
  category: "Базовые",
  inputs: ["in"],
  outputs: ["out"],
  needsInputColumns: true,
  createData: () => ({
    kind: "formula",
    label: "Formula",
    fields: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const deduped = new Map<string, FormulaField>();
    for (const f of data.fields) {
      const name = f.name.trim();
      const expression = f.expression.trim();
      if (!name || !expression) {
        continue;
      }
      if (expression.includes(";")) {
        throw new Error(
          `Выражение Formula для поля "${name}" не может содержать символ ";"`,
        );
      }
      deduped.set(name, { ...f, name, expression });
    }

    if (deduped.size === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const inputCols = new Set(ctx.inputColumns.in ?? []);
    const replaceExprs: string[] = [];
    const addExprs: string[] = [];

    for (const f of deduped.values()) {
      const compiled = `(${f.expression}\n) AS ${escapeIdentifier(f.name)}`;
      if (inputCols.has(f.name)) {
        replaceExprs.push(compiled);
      } else {
        addExprs.push(compiled);
      }
    }

    let selectClause = "*";
    if (replaceExprs.length > 0) {
      selectClause += ` REPLACE (${replaceExprs.join(", ")})`;
    }
    if (addExprs.length > 0) {
      selectClause += `, ${addExprs.join(", ")}`;
    }

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT ${selectClause} FROM ${parent}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) => `Полей: ${data.fields.length}`,
});
