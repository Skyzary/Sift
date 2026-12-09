import { escapeIdentifier } from "../sql-utils";
import type { FormulaNodeData } from "../types";
import { defineNode } from "./types";

export const formulaNodeDef = defineNode<FormulaNodeData>({
  kind: "formula",
  title: "Formula",
  description: "Вычисляемые поля (SQL-выражения)",
  category: "Базовые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "formula",
    label: "Formula",
    fields: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const valid = data.fields.filter(
      (f) => f.name.trim().length > 0 && f.expression.trim().length > 0,
    );
    if (valid.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const exprs = valid.map(
      (f) => `(${f.expression}) AS ${escapeIdentifier(f.name.trim())}`,
    );

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT *, ${exprs.join(", ")} FROM ${parent}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) => `Полей: ${data.fields.length}`,
});
